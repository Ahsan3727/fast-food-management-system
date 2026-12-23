import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { createPrintAgentServer, PrintQueueAgent } from '../src/agent.js';
import { buildEscPosTicket } from '../src/escpos.js';

function startMockPrinter(onPacket) {
  const server = net.createServer((sock) => {
    const chunks = [];
    sock.on('data', (chunk) => chunks.push(chunk));
    sock.on('end', () => onPacket(Buffer.concat(chunks).toString('ascii')));
  });
  return server;
}

function closeServer(server) {
  if (!server) return Promise.resolve();
  server.closeAllConnections?.();
  return new Promise((resolve) => server.close(() => resolve()));
}

test('buildEscPosTicket produces ESC/POS bytes for KOT and receipt', () => {
  const buf = buildEscPosTicket({
    orderNumber: 'FD-700',
    customerName: 'Usman',
    totalPaisa: 95000,
    items: [{ name: 'Zinger Burger', quantity: 2, sizeLabel: 'Large', addOns: ['Cheese'] }],
  });
  assert.ok(buf.toString('ascii').includes('KITCHEN ORDER TICKET (KOT)'));
  assert.ok(buf.toString('ascii').includes('#FD-700'));
  assert.ok(buf.toString('ascii').includes('TOTAL COD: Rs. 950'));
});

test('PrintQueueAgent queues failed jobs when printer is unplugged and prints once reconnected', async (t) => {
  const received = [];
  let pendingResolve = null;
  const waitPacket = () => new Promise((resolve) => {
    pendingResolve = resolve;
  });
  const onPacket = (pkt) => {
    received.push(pkt);
    if (pendingResolve) {
      const fn = pendingResolve;
      pendingResolve = null;
      fn();
    }
  };

  let server = startMockPrinter(onPacket);
  let httpServer = null;
  t.after(async () => {
    await closeServer(server);
    await closeServer(httpServer);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 9198;

  const agent = new PrintQueueAgent({ printerHost: '127.0.0.1', printerPort: port, maxRetries: 5 });
  const p1 = waitPacket();
  const okRes = await agent.enqueuePrint({ orderNumber: 'FD-701', totalPaisa: 50000, items: [{ name: 'Fries', quantity: 1 }] });
  await p1;
  assert.equal(okRes.status, 'printed');
  assert.equal(agent.getStatus().printerHealthy, true);
  assert.equal(received.length, 1);

  await closeServer(server);
  server = null;
  const queuedRes = await agent.enqueuePrint({ orderNumber: 'FD-702', totalPaisa: 60000, items: [{ name: 'Wrap', quantity: 1 }] });
  assert.equal(queuedRes.status, 'retrying');
  assert.equal(agent.getStatus().printerHealthy, false);
  assert.equal(agent.getStatus().queuedJobs, 1);

  server = startMockPrinter(onPacket);
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  const p2 = waitPacket();
  await agent.drain();
  await p2;
  assert.equal(agent.getStatus().printerHealthy, true);
  assert.equal(agent.getStatus().queuedJobs, 0);
  assert.equal(received.length, 2);
  await closeServer(server);
  server = null;

  httpServer = createPrintAgentServer(agent);
  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const httpAddr = httpServer.address();
  const httpRes = await fetch(`http://127.0.0.1:${httpAddr.port}/status`);
  assert.equal(httpRes.status, 200);
  await closeServer(httpServer);
  httpServer = null;
});
