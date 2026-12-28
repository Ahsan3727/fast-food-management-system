import toast from 'react-hot-toast';
import { v4 as uuidv4 } from 'uuid';
import api from '@/lib/api';
import { QK } from '@/api/queryKeys';
import { clearCheckoutDraft, withCheckoutWebLock } from '@/lib/checkout-draft';
import { getCachedFcmToken } from '@/lib/push';
import { normalizePakistaniPhone } from '@fastfood/utils';
import type { User } from '@/store/auth.store';
import type { QueryClient } from '@tanstack/react-query';

export interface CheckoutForm {
  customerName: string;
  customerPhone: string;
  addressLine: string;
  landmark?: string;
  notes?: string;
  lat: number;
  lng: number;
}

export async function submitCheckoutOrder(opts: {
  values: CheckoutForm;
  signedUser?: User;
  items: any[];
  paymentMethod?: 'cod' | 'easypaisa' | 'jazzcash';
  appliedPromoCode?: string;
  redeemPoints: boolean;
  maxRedeemPoints: number;
  saveAddress: boolean;
  saveLabel: 'Home' | 'Work' | 'Other';
  savedAddressesCount: number;
  currentSessionLevel: string;
  idempotencyRef: { current: { key: string; sig: string } };
  setCustomerProfile: (v: { name: string; phone: string; defaultAddress: string }) => void;
  setUser: (u: User) => void;
  clearCart: () => void;
  qc: QueryClient;
  onPhoneBusy: () => void;
}): Promise<string | null> {
  const {
    values,
    signedUser,
    items,
    paymentMethod = 'cod',
    appliedPromoCode,
    redeemPoints,
    maxRedeemPoints,
    saveAddress,
    saveLabel,
    savedAddressesCount,
    currentSessionLevel,
    idempotencyRef,
    setCustomerProfile,
    setUser,
    clearCart,
    qc,
    onPhoneBusy,
  } = opts;

  const cleanName = values.customerName.trim();
  const cleanPhone = normalizePakistaniPhone(values.customerPhone.trim());
  const cleanAddr = values.addressLine.trim();

  setCustomerProfile({
    name: cleanName,
    phone: cleanPhone,
    defaultAddress: cleanAddr,
  });

  const effectiveLevel = signedUser?.sessionLevel ?? currentSessionLevel;
  const lat = Number(values.lat);
  const lng = Number(values.lng);
  const deviceFcmToken = getCachedFcmToken();
  const payload = {
    items: items.map((i) => ({
      menuItemId: i.menuItemId,
      quantity: i.quantity,
      sizeLabel: i.sizeLabel,
      addOns: i.addOns,
    })),
    deliveryAddress: {
      lat,
      lng,
      addressLine: cleanAddr,
      landmark: values.landmark?.trim() || undefined,
    },
    payment: { method: paymentMethod },
    contactName: cleanName,
    contactPhone: cleanPhone,
    notes: values.notes?.trim() || undefined,
    promoCode: appliedPromoCode || undefined,
    redeemPoints:
      effectiveLevel === 'verified' && redeemPoints && maxRedeemPoints > 0
        ? maxRedeemPoints
        : undefined,
    ...(deviceFcmToken ? { deviceFcmToken } : {}),
  };

  const sig = JSON.stringify(payload);
  if (idempotencyRef.current.sig !== sig) {
    idempotencyRef.current = { key: uuidv4(), sig };
  }

  try {
    const { data: order } = await withCheckoutWebLock(() =>
      api.post('/orders', payload, {
        headers: { 'idempotency-key': idempotencyRef.current.key },
      }),
    );

    if (paymentMethod !== 'cod' && order?._id) {
      await api.post('/payments/intent', { orderId: order._id, method: paymentMethod }).catch(() => {});
    }

    if (saveAddress && effectiveLevel === 'verified') {
      try {
        const res = await api.post('/users/me/address', {
          label: saveLabel,
          addressLine: cleanAddr,
          landmark: values.landmark?.trim() || undefined,
          lat,
          lng,
          isDefault: savedAddressesCount === 0,
        });
        if (res.data?.user) setUser(res.data.user);
      } catch {
        // best-effort
      }
    }

    clearCheckoutDraft();
    idempotencyRef.current = { key: uuidv4(), sig: '' };
    clearCart();
    void qc.invalidateQueries({ queryKey: QK.myOrders });
    void qc.invalidateQueries({ queryKey: QK.profile });
    toast.success(`Order #${order.orderNumber} placed!`);
    return order._id;
  } catch (err: any) {
    const data = err?.response?.data;
    if (err?.response?.status === 409 && data?.code === 'PHONE_BUSY') {
      const supportHint = data?.restaurantPhone ? ` Or call ${data.restaurantPhone}.` : '';
      toast.error((data?.message || 'Active order limit reached on this number.') + supportHint, {
        duration: 6000,
      });
      if (data?.canVerify) {
        onPhoneBusy();
      }
      return null;
    }
    toast.error(data?.message ?? 'Failed to place order');
    return null;
  }
}
