# Kitchen ESC/POS Printing Bridge (`WP-25`)

## Architecture

[`tools/print-agent/`](../tools/print-agent/) provides a zero-dependency local Node.js printing bridge (`@fastfood/print-agent`) linking the Admin Portal browser to raw TCP port `9100` ESC/POS thermal receipt printers over the kitchen LAN.

```
Admin Portal (Browser)
   ├─ Configured VITE_PRINT_AGENT_URL (http://127.0.0.1:9199) ──▶ POST /print ──▶ LAN ESC/POS Printer (:9100)
   │                                                                   │ (on offline/timeout: queued & retried)
   └─ Agent unavailable or unconfigured ────────────────────────▶ Browser KOT Print Dialog (`printKotReceipt`)
```

## Configuration & Commands

```bash
cd tools/print-agent
PRINTER_HOST=192.168.1.50 PRINTER_PORT=9100 PRINT_AGENT_PORT=9199 pnpm start
```

Admin frontend environment variable (optional):
- `VITE_PRINT_AGENT_URL=http://127.0.0.1:9199`

## Failure Handling & Hardware Verification

- When the kitchen printer is unplugged, `PrintQueueAgent` preserves jobs in memory (`queued`), reports `503` on `/status` with `printerHealthy: false`, drains automatically once TCP `:9100` reconnects, and Admin always falls back cleanly to browser print (`printKotReceipt`).
- Automated fake-socket test: `pnpm --filter @fastfood/print-agent test` (or `node --test tools/print-agent/test/agent.test.js`).
