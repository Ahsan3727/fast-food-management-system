import type { SavedAddress } from '@/store/auth.store';

export function computeCheckoutPricing(opts: {
  subtotalPaisa: number;
  appConfig: any;
  appliedPromoDiscountPaisa?: number;
  availablePoints: number;
  redeemPoints: boolean;
}) {
  const { subtotalPaisa, appConfig, availablePoints, redeemPoints } = opts;
  const freeThreshold = appConfig?.freeDeliveryOverPaisa ?? 100_000;
  const standardFee = appConfig?.deliveryFeePaisa ?? 10_000;
  const deliveryPaisa = subtotalPaisa >= freeThreshold ? 0 : standardFee;
  const promoDiscountPaisa = opts.appliedPromoDiscountPaisa
    ? Math.min(subtotalPaisa, opts.appliedPromoDiscountPaisa)
    : 0;

  const loyaltyEnabled = appConfig?.loyaltyEnabled !== false;
  const pointValuePaisa = appConfig?.loyaltyPointValuePaisa ?? 100;
  const afterPromoSubtotal = Math.max(0, subtotalPaisa - promoDiscountPaisa);
  const maxRedeemPoints =
    loyaltyEnabled && availablePoints > 0 && pointValuePaisa > 0
      ? Math.min(availablePoints, Math.floor(afterPromoSubtotal / pointValuePaisa))
      : 0;
  const loyaltyDiscountPaisa =
    redeemPoints && maxRedeemPoints > 0
      ? Math.min(afterPromoSubtotal, maxRedeemPoints * pointValuePaisa)
      : 0;
  const totalWithDelivery =
    Math.max(0, subtotalPaisa - promoDiscountPaisa - loyaltyDiscountPaisa) + deliveryPaisa;

  return {
    deliveryPaisa,
    promoDiscountPaisa,
    loyaltyEnabled,
    pointValuePaisa,
    maxRedeemPoints,
    loyaltyDiscountPaisa,
    totalWithDelivery,
  };
}

export function extractSavedAddresses(profile: any): SavedAddress[] {
  const list: SavedAddress[] = Array.isArray(profile?.savedAddresses)
    ? profile.savedAddresses.filter(
        (a: any) => a?.addressLine && Number.isFinite(a?.lat) && Number.isFinite(a?.lng),
      )
    : [];
  if (
    list.length === 0 &&
    profile?.savedAddress?.addressLine &&
    Number.isFinite(profile?.savedAddress?.lat) &&
    Number.isFinite(profile?.savedAddress?.lng)
  ) {
    return [
      {
        id: 'default',
        label: 'Saved',
        addressLine: profile.savedAddress.addressLine,
        landmark: profile.savedAddress.landmark,
        lat: profile.savedAddress.lat,
        lng: profile.savedAddress.lng,
        isDefault: true,
      },
    ];
  }
  return list;
}
