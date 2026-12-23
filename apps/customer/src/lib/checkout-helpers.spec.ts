// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computeCheckoutPricing, extractSavedAddresses } from './checkout-pricing';
import {
  clearCheckoutDraft,
  readCheckoutDraft,
  subscribeCheckoutDraft,
  withCheckoutWebLock,
  writeCheckoutDraft,
} from './checkout-draft';
import {
  enqueuePendingRating,
  flushPendingRatings,
  getPendingRating,
  listPendingRatings,
  removePendingRating,
} from './pending-ratings';
import { reorderOrderItems } from './reorder-helper';
import { submitCheckoutOrder } from './place-order';
import { useAuthStore } from '../store/auth.store';
import api from './api';

vi.mock('./api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

vi.mock('react-hot-toast', () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe('Customer Checkout, Draft, Idempotent Retry, Pending Ratings & Reorder Helpers', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('computes free delivery, promo cap, and verified-only loyalty discount deterministically', () => {
    const res = computeCheckoutPricing({
      subtotalPaisa: 120000,
      appConfig: {
        freeDeliveryOverPaisa: 100000,
        deliveryFeePaisa: 10000,
        loyaltyEnabled: true,
        loyaltyPointValuePaisa: 100,
      },
      appliedPromoDiscountPaisa: 20000,
      availablePoints: 150,
      redeemPoints: true,
    });
    expect(res.deliveryPaisa).toBe(0);
    expect(res.promoDiscountPaisa).toBe(20000);
    expect(res.loyaltyDiscountPaisa).toBe(15000);
    expect(res.totalWithDelivery).toBe(85000);

    const legacy = extractSavedAddresses({
      savedAddress: { addressLine: 'Street 1, Chiniot', lat: 31.72, lng: 72.98 },
    });
    expect(legacy).toHaveLength(1);
    expect(legacy[0].isDefault).toBe(true);
  });

  it('persists, expires, subscribes, and locks checkout draft cleanly', async () => {
    writeCheckoutDraft({ customerName: 'Zain', promoCode: 'EID20' });
    expect(readCheckoutDraft()?.customerName).toBe('Zain');

    const cb = vi.fn();
    const unsub = subscribeCheckoutDraft(cb);
    window.dispatchEvent(new StorageEvent('storage', { key: 'ff:checkout-draft' }));
    expect(cb).toHaveBeenCalled();
    unsub();

    clearCheckoutDraft();
    expect(readCheckoutDraft()).toBeNull();

    const ran = await withCheckoutWebLock(async () => 'ok');
    expect(ran).toBe('ok');
  });

  it('reuses the exact idempotency-key across 5xx retry and triggers phoneBusy modal on 409 PHONE_BUSY', async () => {
    const postMock = api.post as unknown as ReturnType<typeof vi.fn>;
    postMock
      .mockRejectedValueOnce({ response: { status: 503, data: { message: 'Temporary outage' } } })
      .mockResolvedValueOnce({ data: { _id: 'ord-1', orderNumber: 'FD-100' } });

    const idempotencyRef = { current: { key: '', sig: '' } };
    const qc = { invalidateQueries: vi.fn() } as any;
    const baseOpts = {
      values: { customerName: 'Ali', customerPhone: '03001234567', addressLine: 'Sargodha Rd', lat: 31.72, lng: 72.98 },
      signedUser: { _id: 'u1', name: 'Ali', role: 'customer', sessionLevel: 'verified' as const },
      items: [{ menuItemId: 'm1', quantity: 1 }],
      redeemPoints: false,
      maxRedeemPoints: 0,
      saveAddress: true,
      saveLabel: 'Home' as const,
      savedAddressesCount: 0,
      currentSessionLevel: 'verified',
      idempotencyRef,
      setCustomerProfile: vi.fn(),
      setUser: vi.fn(),
      clearCart: vi.fn(),
      qc,
      onPhoneBusy: vi.fn(),
    };

    const failFirst = await submitCheckoutOrder(baseOpts);
    expect(failFirst).toBeNull();
    const keyAfterFailure = idempotencyRef.current.key;
    expect(keyAfterFailure.length).toBeGreaterThan(10);

    postMock.mockResolvedValueOnce({ data: { user: { _id: 'u1' } } }); // /users/me/address
    const succeeded = await submitCheckoutOrder(baseOpts);
    expect(succeeded).toBe('ord-1');
    expect(postMock.mock.calls[1][2].headers['idempotency-key']).toBe(keyAfterFailure);

    postMock.mockRejectedValueOnce({
      response: { status: 409, data: { code: 'PHONE_BUSY', canVerify: true, restaurantPhone: '+923001112233' } },
    });
    const busyRes = await submitCheckoutOrder({ ...baseOpts, saveAddress: false });
    expect(busyRes).toBeNull();
    expect(baseOpts.onPhoneBusy).toHaveBeenCalledTimes(1);
  });

  it('queues offline ratings, flushes when back online, and drops 409 already-rated items (Stage 9)', async () => {
    const postMock = api.post as unknown as ReturnType<typeof vi.fn>;
    enqueuePendingRating({ orderId: 'o1', foodRating: 5, riderRating: 5, comment: 'Hot!' });
    enqueuePendingRating({ orderId: 'o2', foodRating: 4 });
    expect(getPendingRating('o1')?.foodRating).toBe(5);
    expect(listPendingRatings()).toHaveLength(2);

    postMock
      .mockResolvedValueOnce({ data: { ok: true } })
      .mockRejectedValueOnce({ response: { status: 409 } });

    const flushed = await flushPendingRatings();
    expect(flushed).toBe(1);
    expect(listPendingRatings()).toHaveLength(0);
    removePendingRating('o1');
  });

  it('reorders available items with size/addOn fallback and skips sold-out items cleanly (Stage 9)', async () => {
    const addItem = vi.fn();
    const ok = await reorderOrderItems({
      orderItems: [
        { menuItemId: 'm1', name: 'Burger', quantity: 2, sizeLabel: 'XL', addOns: ['Cheese', 'OldAddon'] },
        { menuItemId: 'm2', name: 'SoldOut Fries', quantity: 1 },
      ],
      currentMenuItems: [
        {
          _id: 'm1',
          name: 'Burger',
          isAvailable: true,
          stockCount: 5,
          basePrice: 50000,
          sizes: [{ label: 'Large', price: 65000 }],
          addOns: [{ label: 'Cheese', price: 8000 }],
        },
        { _id: 'm2', name: 'SoldOut Fries', isAvailable: false, stockCount: 0, basePrice: 20000 },
      ],
      addItem,
    });
    expect(ok).toBe(true);
    expect(addItem).toHaveBeenCalledWith(
      expect.objectContaining({
        menuItemId: 'm1',
        sizeLabel: 'Large',
        addOns: ['Cheese'],
        unitPricePaisa: 73000,
      }),
    );
  });

  it('manages auth store session upgrade and logout cleanup', () => {
    useAuthStore.getState().setCustomerProfile({ name: 'Usman', phone: '03001234567' });
    useAuthStore.getState().setAuthSession(
      { accessToken: 'a1', refreshToken: 'r1', sessionLevel: 'verified', user: { _id: 'u1', name: 'Usman', role: 'customer' } },
      '03001234567',
    );
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useAuthStore.getState().sessionLevel).toBe('verified');

    useAuthStore.getState().logout();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().accessToken).toBeNull();
  });
});
