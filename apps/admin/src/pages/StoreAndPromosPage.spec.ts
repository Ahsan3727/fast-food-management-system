import { describe, expect, it } from 'vitest';
import { DiscountType } from '@fastfood/shared-types';
import { buildCreatePromoPayload, buildStoreSettingsPayload } from './StoreAndPromosPage';

describe('StoreAndPromosPage payload builders (WP-04)', () => {
  it('omits restaurantLat/restaurantLng, caps radius at 15 km, and includes otpVerificationRequired', () => {
    const payload = buildStoreSettingsPayload({
      isAdmin: true,
      isOpen: true,
      closedReason: '',
      busyMode: false,
      busyExtraMinutes: '15',
      restaurantName: 'FastFood',
      restaurantPhone: '+923001234567',
      restaurantAddress: 'Chiniot, Punjab',
      openingTime: '11:00',
      closingTime: '23:59',
      basePrepMinutes: '15',
      deliveryFeeRupees: '100',
      freeOverRupees: '1000',
      minOrderRupees: '0',
      maxRadiusKm: '50',
      maxActiveCodOrders: '2',
      otpVerificationRequired: true,
      loyaltyEnabled: true,
      loyaltyEarnPercent: '5',
      loyaltyPointValueRupees: '1',
      minVersion: '1.0.0',
    });

    expect(payload).not.toHaveProperty('restaurantLat');
    expect(payload).not.toHaveProperty('restaurantLng');
    expect(payload.maxDeliveryRadiusKm).toBe(15);
    expect(payload.otpVerificationRequired).toBe(true);
  });

  it('sends usageLimit instead of maxUses for promos', () => {
    const payload = buildCreatePromoPayload({
      promoCode: 'eid20',
      promoDesc: 'Eid special',
      discountType: DiscountType.PERCENT,
      discountValue: '20',
      promoMinOrder: '500',
      promoMaxDiscount: '300',
      promoUsageLimit: '100',
    });

    expect(payload).not.toHaveProperty('maxUses');
    expect(payload.usageLimit).toBe(100);
    expect(payload.code).toBe('EID20');
  });
});
