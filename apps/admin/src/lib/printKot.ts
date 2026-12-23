import { formatMoneyCompact, formatDateTime } from '@fastfood/utils';

function esc(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function tryPrintBridgeKot(
  order: any,
  kind: 'kot' | 'receipt' = 'kot',
  agentUrlOverride?: string,
): Promise<{ printedViaAgent: boolean; printerHealthy: boolean; error?: string }> {
  const agentUrl =
    agentUrlOverride ??
    (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_PRINT_AGENT_URL;
  if (!agentUrl) {
    return { printedViaAgent: false, printerHealthy: false };
  }
  try {
    const res = await fetch(`${agentUrl.replace(/\/+$/, '')}/print`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order, kind }),
    });
    const data = await res.json().catch(() => ({}));
    return {
      printedViaAgent: res.ok,
      printerHealthy: Boolean(data?.printerHealthy ?? res.ok),
      error: data?.lastError || (res.ok ? undefined : `HTTP ${res.status}`),
    };
  } catch (err: any) {
    return {
      printedViaAgent: false,
      printerHealthy: false,
      error: err?.message || 'Print bridge unreachable',
    };
  }
}

export function openBrowserKotPopup(order: any, restaurantName = 'FastFood') {
  const items = Array.isArray(order?.items) ? order.items : [];
  const win = window.open('', '_blank', 'width=360,height=640');
  if (!win) return;

  const address =
    order?.deliveryAddress?.addressLine ||
    order?.address?.street ||
    order?.address?.formatted ||
    'Delivery';

  const rowsHtml = items
    .map((it: any) => {
      const name = esc(it.nameSnapshot || it.name);
      const size = it.sizeLabel ? ` (${esc(it.sizeLabel)})` : '';
      const addOns =
        Array.isArray(it.addOns) && it.addOns.length > 0
          ? `<div style="font-size:11px;padding-left:14px;">+ ${it.addOns
              .map((a: any) => esc(typeof a === 'string' ? a : a?.label || a?.name))
              .filter(Boolean)
              .join(', ')}</div>`
          : '';
      const lineTotal = it.lineTotalPaisa ?? (it.unitPricePaisa || 0) * (it.quantity || 1);
      return `<div style="margin:6px 0;"><div style="display:flex;justify-content:space-between;font-weight:700;"><span>${it.quantity}x ${name}${size}</span><span>${esc(formatMoneyCompact(lineTotal))}</span></div>${addOns}</div>`;
    })
    .join('');

  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>KOT #${esc(order?.orderNumber)}</title>
<style>
  @page { size: 80mm auto; margin: 4mm; }
  body { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; width: 72mm; margin: 0 auto; padding: 6px; font-size: 12px; color: #000; }
  h1 { font-size: 16px; text-align: center; margin: 0 0 4px; }
  .center { text-align: center; font-size: 11px; }
  hr { border: 0; border-top: 1px dashed #000; margin: 8px 0; }
  .row { display: flex; justify-content: space-between; margin: 3px 0; }
  .bold { font-weight: 800; }
</style>
</head>
<body>
  <h1>${esc(restaurantName)}</h1>
  <div class="center bold" style="font-size:14px;">KITCHEN ORDER #${esc(order?.orderNumber)}</div>
  <div class="center">${esc(formatDateTime(order?.createdAt || new Date().toISOString()))}</div>
  <hr />
  <div><strong>Customer:</strong> ${esc(order?.customerName || 'Guest')}</div>
  <div><strong>Phone:</strong> ${esc(order?.customerPhone || '—')}</div>
  <div><strong>Address:</strong> ${esc(address)}</div>
  ${order?.deliveryAddress?.landmark ? `<div><strong>Landmark:</strong> ${esc(order.deliveryAddress.landmark)}</div>` : ''}
  ${order?.notes ? `<div style="margin-top:4px;padding:4px;border:1px solid #000;"><strong>NOTE:</strong> ${esc(order.notes)}</div>` : ''}
  <hr />
  ${rowsHtml}
  <hr />
  ${(order?.discountPaisa ?? 0) > 0 ? `<div class="row"><span>Promo (${esc(order.promoCode)})</span><span>-${esc(formatMoneyCompact(order.discountPaisa))}</span></div>` : ''}
  ${(order?.loyaltyDiscountPaisa ?? 0) > 0 ? `<div class="row"><span>Loyalty</span><span>-${esc(formatMoneyCompact(order.loyaltyDiscountPaisa))}</span></div>` : ''}
  <div class="row"><span>Delivery Fee</span><span>${order?.deliveryFeePaisa === 0 ? 'FREE' : esc(formatMoneyCompact(order?.deliveryFeePaisa || 0))}</span></div>
  <div class="row bold" style="font-size:15px;"><span>COD DUE</span><span>${esc(formatMoneyCompact(order?.totalPaisa || 0))}</span></div>
  <hr />
  <div class="center">Thank you!</div>
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
}

export function printKotReceipt(order: any, restaurantName = 'FastFood', agentUrlOverride?: string) {
  const configuredUrl =
    agentUrlOverride ??
    (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_PRINT_AGENT_URL;
  if (!configuredUrl) {
    openBrowserKotPopup(order, restaurantName);
    return;
  }
  void tryPrintBridgeKot(order, 'kot', configuredUrl).then((res) => {
    if (!res.printedViaAgent) {
      openBrowserKotPopup(order, restaurantName);
    }
  });
}
