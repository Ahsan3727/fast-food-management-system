import toast from 'react-hot-toast';
import { MAX_LINE_QTY } from '@fastfood/shared-types';
import api from '@/lib/api';

export async function reorderOrderItems(opts: {
  orderItems: any[];
  currentMenuItems?: any[];
  addItem: (item: any) => void;
}): Promise<boolean> {
  let itemsList = opts.currentMenuItems;
  if (!itemsList || itemsList.length === 0) {
    try {
      const res = await api.get('/menu');
      itemsList = res.data;
    } catch {
      toast.error('Could not refresh menu items. Please try again.');
      return false;
    }
  }

  const menuMap = new Map((itemsList || []).map((m: any) => [m._id, m]));
  let addedCount = 0;
  let skippedCount = 0;

  for (const item of opts.orderItems) {
    const current = menuMap.get(item.menuItemId);
    if (!current || !current.isAvailable || current.stockCount === 0) {
      skippedCount++;
      toast.error(`"${item.name}" is currently unavailable and was skipped`);
      continue;
    }

    let resolvedSize: string | undefined = item.sizeLabel ?? undefined;
    let unitPrice = current.basePrice;
    if (resolvedSize) {
      const matchingSize = current.sizes?.find((s: any) => s.label === resolvedSize);
      if (matchingSize) {
        unitPrice = matchingSize.price;
      } else if (current.sizes?.length > 0) {
        resolvedSize = current.sizes[0].label;
        unitPrice = current.sizes[0].price;
      } else {
        resolvedSize = undefined;
      }
    }

    const validAddOns: string[] = [];
    for (const addOnLabel of item.addOns || []) {
      const matchingAddon = current.addOns?.find((a: any) => a.label === addOnLabel);
      if (matchingAddon) {
        validAddOns.push(matchingAddon.label);
        unitPrice += matchingAddon.price;
      }
    }

    const maxQty =
      current.stockCount != null ? Math.min(MAX_LINE_QTY, current.stockCount) : MAX_LINE_QTY;
    opts.addItem({
      menuItemId: current._id,
      name: current.name,
      image: current.image ?? undefined,
      emoji: current.emoji ?? undefined,
      sizeLabel: resolvedSize,
      addOns: validAddOns,
      unitPricePaisa: unitPrice,
      quantity: Math.min(item.quantity || 1, Math.max(1, maxQty)),
    });
    addedCount++;
  }

  if (addedCount > 0) {
    toast.success(
      skippedCount > 0
        ? `${addedCount} items added to cart (${skippedCount} unavailable)`
        : 'Items added to cart!',
    );
    return true;
  }

  toast.error('None of the items from this order are currently available');
  return false;
}
