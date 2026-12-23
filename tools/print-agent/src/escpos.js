const ESC = 0x1b;
const GS = 0x1d;

export function formatMoneyPaisa(paisa) {
  const rupees = Math.round(Number(paisa || 0) / 100);
  return `Rs. ${rupees.toLocaleString('en-US')}`;
}

export function buildEscPosTicket(order, kind = 'kot') {
  const lines = [];
  const init = Buffer.from([ESC, 0x40]); // ESC @ initialize
  const boldOn = Buffer.from([ESC, 0x45, 0x01]);
  const boldOff = Buffer.from([ESC, 0x45, 0x00]);
  const alignCenter = Buffer.from([ESC, 0x61, 0x01]);
  const alignLeft = Buffer.from([ESC, 0x61, 0x00]);
  const cut = Buffer.from([GS, 0x56, 0x41, 0x03]); // GS V A 3 partial cut

  lines.push(init, alignCenter, boldOn);
  lines.push(Buffer.from(kind === 'receipt' ? 'FASTFOOD CHINIOT - RECEIPT\n' : 'KITCHEN ORDER TICKET (KOT)\n', 'ascii'));
  lines.push(Buffer.from(`#${String(order.orderNumber || order._id || 'ORDER')}\n`, 'ascii'));
  lines.push(boldOff, alignLeft);
  lines.push(Buffer.from(`Printed: ${new Date().toISOString()}\n`, 'ascii'));
  if (order.customerName) {
    lines.push(Buffer.from(`Customer: ${String(order.customerName).slice(0, 32)}\n`, 'ascii'));
  }
  lines.push(Buffer.from('--------------------------------\n', 'ascii'));

  for (const item of order.items || []) {
    const qty = Number(item.quantity || 1);
    const size = item.sizeLabel ? ` (${item.sizeLabel})` : '';
    const lineText = `${qty}x ${String(item.name || 'Item')}${size}`.slice(0, 42);
    lines.push(Buffer.from(`${lineText}\n`, 'ascii'));
    if (Array.isArray(item.addOns) && item.addOns.length > 0) {
      lines.push(Buffer.from(`   + ${item.addOns.join(', ').slice(0, 36)}\n`, 'ascii'));
    }
  }

  lines.push(Buffer.from('--------------------------------\n', 'ascii'));
  if (order.notes) {
    lines.push(Buffer.from(`NOTE: ${String(order.notes).slice(0, 64)}\n`, 'ascii'));
  }
  lines.push(boldOn);
  lines.push(Buffer.from(`TOTAL COD: ${formatMoneyPaisa(order.totalPaisa)}\n\n\n`, 'ascii'));
  lines.push(boldOff, cut);

  return Buffer.concat(lines);
}
