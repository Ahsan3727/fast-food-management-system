import http from 'node:http';
import net from 'node:net';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildEscPosTicket } from './escpos.js';

export function sendToThermalPrinter({ host, port, payload, timeoutMs = 2000 }) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    let settled = false;

    const finish = (err) => {
      if (settled) return;
      settled = true;
      if (err) {
        socket.destroy();
        reject(err);
      } else {
        resolve();
      }
    };

    socket.setTimeout(timeoutMs, () => finish(new Error('Printer TCP timeout')));
    socket.on('error', (err) => finish(err));
    socket.on('close', (hadError) => {
      if (!settled && !hadError) finish();
    });
    socket.on('connect', () => {
      socket.end(payload);
    });
  });
}

export class PrintQueueAgent {
  constructor(opts = {}) {
    this.printerHost = opts.printerHost || process.env.PRINTER_HOST || '127.0.0.1';
    this.printerPort = Number(opts.printerPort || process.env.PRINTER_PORT || 9100);
    this.maxRetries = opts.maxRetries ?? 5;
    this.retryDelayMs = opts.retryDelayMs ?? 1500;
    this.timeoutMs = opts.timeoutMs ?? 2000;
    this.sender = opts.sender || sendToThermalPrinter;
    this.queue = [];
    this.completed = new Map();
    this.lastError = null;
    this.printerHealthy = true;
    this.draining = false;
  }

  async enqueuePrint(order, kind = 'kot') {
    const job = {
      id: randomUUID(),
      orderId: String(order._id || order.orderNumber || 'unknown'),
      orderNumber: String(order.orderNumber || ''),
      kind,
      payload: buildEscPosTicket(order, kind),
      attempts: 0,
      status: 'queued',
      createdAt: Date.now(),
    };
    this.queue.push(job);
    await this.drain();
    const settled = this.completed.get(job.id) || this.queue.find((q) => q.id === job.id) || job;
    return {
      jobId: job.id,
      status: settled.status,
      attempts: settled.attempts,
      printerHealthy: this.printerHealthy,
      lastError: this.lastError,
    };
  }

  async drain() {
    if (this.draining) return;
    this.draining = true;
    try {
      while (this.queue.length > 0) {
        const job = this.queue[0];
        job.attempts += 1;
        try {
          await this.sender({
            host: this.printerHost,
            port: this.printerPort,
            payload: job.payload,
            timeoutMs: this.timeoutMs,
          });
          job.status = 'printed';
          this.printerHealthy = true;
          this.lastError = null;
          this.queue.shift();
          this.completed.set(job.id, job);
          if (this.completed.size > 200) {
            const firstKey = this.completed.keys().next().value;
            this.completed.delete(firstKey);
          }
        } catch (err) {
          this.printerHealthy = false;
          this.lastError = err?.message || 'Printer connection failed';
          job.status = job.attempts >= this.maxRetries ? 'failed' : 'retrying';
          if (job.status === 'failed') {
            this.queue.shift();
            this.completed.set(job.id, job);
          } else {
            break;
          }
        }
      }
    } finally {
      this.draining = false;
    }
  }

  getStatus() {
    return {
      printerHost: this.printerHost,
      printerPort: this.printerPort,
      printerHealthy: this.printerHealthy,
      lastError: this.lastError,
      queuedJobs: this.queue.length,
      completedJobs: this.completed.size,
    };
  }
}

export function createPrintAgentServer(agent = new PrintQueueAgent(), allowOrigin = '*') {
  return http.createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', allowOrigin);
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === 'GET' && (req.url === '/health' || req.url === '/status')) {
      const status = agent.getStatus();
      res.writeHead(status.printerHealthy ? 200 : 503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(status));
      return;
    }

    if (req.method === 'POST' && req.url === '/print') {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      try {
        const body = JSON.parse(raw || '{}');
        if (!body?.order) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ message: 'Missing order payload' }));
          return;
        }
        const out = await agent.enqueuePrint(body.order, body.kind === 'receipt' ? 'receipt' : 'kot');
        res.writeHead(out.status === 'printed' ? 200 : 202, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(out));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: err?.message || 'Invalid JSON' }));
      }
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ message: 'Not found' }));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PRINT_AGENT_PORT || 9199);
  const agent = new PrintQueueAgent();
  const timer = setInterval(() => void agent.drain(), agent.retryDelayMs);
  timer.unref?.();
  const server = createPrintAgentServer(agent, process.env.PRINT_AGENT_CORS || '*');
  server.listen(port, '127.0.0.1', () => {
    console.log(`FastFood Print Agent listening on http://127.0.0.1:${port}`);
  });
}
