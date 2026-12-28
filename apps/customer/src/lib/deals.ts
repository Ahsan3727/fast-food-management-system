import { computeDealSavings, formatMoneyCompact } from '@fastfood/utils';
import type { Category, MenuItem } from '@/screens/menu/menu.types';
import { minDisplayPrice } from '@/screens/menu/menu.utils';

const DEALS_CAT_RE = /\bdeals?\b|\bcombos?\b|\boffers?\b/i;

export function isDealsCategory(cat: Pick<Category, 'name' | 'isActive'>): boolean {
  return cat.isActive !== false && DEALS_CAT_RE.test(cat.name ?? '');
}

export function findDealsCategory<T extends Pick<Category, '_id' | 'name' | 'isActive'>>(
  categories: T[],
): T | undefined {
  return categories.find(isDealsCategory);
}

export function isDealMenuItem(
  item: Pick<MenuItem, 'isDeal' | 'categoryId'>,
  dealsCategoryId?: string,
): boolean {
  return Boolean(item.isDeal) || Boolean(dealsCategoryId && item.categoryId === dealsCategoryId);
}

/**
 * Selects all active deal items (items flagged `isDeal` OR inside a Deals/Combos category),
 * deduplicated cleanly and sorted with in-stock items first.
 */
export function selectHomeDeals<T extends MenuItem>(
  categories: Pick<Category, '_id' | 'name' | 'isActive'>[],
  menuItems: T[],
): T[] {
  const dealsCatId = findDealsCategory(categories)?._id;
  const seen = new Set<string>();
  const available: T[] = [];
  const soldOut: T[] = [];

  for (const item of menuItems) {
    if (!item || seen.has(item._id)) continue;
    if (!isDealMenuItem(item, dealsCatId)) continue;
    seen.add(item._id);
    const out = item.isAvailable === false || (item.stockCount != null && item.stockCount <= 0);
    (out ? soldOut : available).push(item);
  }

  return [...available, ...soldOut];
}

/** Builds the primary deal badge text (e.g. "21% OFF", "Save Rs. 200", "Best Value", or "DEAL"). */
export function getDealBadgeText(
  item: Pick<MenuItem, 'basePrice' | 'originalPrice' | 'isDeal' | 'dealBadge' | 'sizes'>,
  dealsCategoryId?: string,
): string | null {
  const displayPrice = minDisplayPrice(item);
  const savings = computeDealSavings(displayPrice, item.originalPrice);
  const custom = item.dealBadge?.trim();

  if (custom) return custom;
  if (savings) {
    return savings.discountPercent >= 1
      ? `${savings.discountPercent}% OFF`
      : `Save ${formatMoneyCompact(savings.savingsPaisa)}`;
  }
  if (item.isDeal || (dealsCategoryId && (item as MenuItem).categoryId === dealsCategoryId)) {
    return 'DEAL';
  }
  return null;
}
