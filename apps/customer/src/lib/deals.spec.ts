// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { computeDealSavings } from '@fastfood/utils';
import { findDealsCategory, getDealBadgeText, selectHomeDeals } from './deals';

describe('Deals Utilities & Selectors', () => {
  it('computeDealSavings validates compare-at prices and computes percentage & paisa savings', () => {
    expect(computeDealSavings(65000, null)).toBeNull();
    expect(computeDealSavings(65000, 65000)).toBeNull();
    expect(computeDealSavings(65000, 50000)).toBeNull();
    expect(computeDealSavings(75000, 100000)).toEqual({
      savingsPaisa: 25000,
      discountPercent: 25,
    });
  });

  it('selectHomeDeals includes flagged deals and Deals-category items with available items first', () => {
    const categories = [
      { _id: 'c-deals', name: 'Deals', isActive: true },
      { _id: 'c-burgers', name: 'Burgers', isActive: true },
    ];
    const items: any[] = [
      { _id: '1', name: 'Sold Out Combo', categoryId: 'c-deals', basePrice: 50000, isAvailable: false, stockCount: 0, sizes: [], addOns: [] },
      { _id: '2', name: 'Regular Burger', categoryId: 'c-burgers', basePrice: 35000, isAvailable: true, sizes: [], addOns: [] },
      { _id: '3', name: 'Featured Burger Deal', categoryId: 'c-burgers', basePrice: 32000, originalPrice: 40000, isDeal: true, isAvailable: true, sizes: [], addOns: [] },
      { _id: '4', name: 'Family Box', categoryId: 'c-deals', basePrice: 150000, originalPrice: 190000, isAvailable: true, sizes: [], addOns: [] },
    ];

    expect(findDealsCategory(categories)?._id).toBe('c-deals');
    const selected = selectHomeDeals(categories, items);
    expect(selected.map((i) => i._id)).toEqual(['3', '4', '1']);
  });

  it('getDealBadgeText respects custom badge, % OFF calculation, and fallback DEAL tag', () => {
    expect(
      getDealBadgeText({ basePrice: 65000, originalPrice: 82000, isDeal: true, dealBadge: 'Family Deal', sizes: [] }),
    ).toBe('Family Deal');
    expect(
      getDealBadgeText({ basePrice: 75000, originalPrice: 100000, isDeal: true, sizes: [] }),
    ).toBe('25% OFF');
    expect(
      getDealBadgeText({ basePrice: 50000, isDeal: true, sizes: [] }),
    ).toBe('DEAL');
  });
});
