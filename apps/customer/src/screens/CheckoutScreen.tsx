import { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { v4 as uuidv4 } from 'uuid';
import api from '@/lib/api';
import { QK } from '@/api/queryKeys';
import { useAppConfig } from '@/hooks/useAppConfig';
import { useCartStore } from '@/store/cart.store';
import { useAuthStore, type SavedAddress, type User } from '@/store/auth.store';
import {
  formatMoneyCompact,
  calculateHaversineDistanceKm,
  estimateDeliveryEtaMinutes,
  isValidPakistaniPhoneInput,
  normalizePakistaniPhone,
  MAX_DELIVERY_RADIUS_KM,
  RESTAURANT_LAT,
  RESTAURANT_LNG,
} from '@fastfood/utils';
import { Icon } from '@/components/Icon';
import { ConnectionBanner } from '@/components/ConnectionBanner';
import { GuestSignInModal } from '@/components/GuestSignInModal';
import { CheckoutContactSection } from '@/components/checkout/CheckoutContactSection';
import { CheckoutEtaBanner } from '@/components/checkout/CheckoutEtaBanner';
import { CheckoutDeliverySection } from '@/components/checkout/CheckoutDeliverySection';
import { CheckoutPromoLoyalty } from '@/components/checkout/CheckoutPromoLoyalty';
import { CheckoutPaymentAndSummary } from '@/components/checkout/CheckoutPaymentAndSummary';
import { CheckoutSubmitBar } from '@/components/checkout/CheckoutSubmitBar';
import { detectCheckoutGpsCoords } from '@/lib/checkout-gps';
import { computeCheckoutPricing, extractSavedAddresses } from '@/lib/checkout-pricing';
import { submitCheckoutOrder, type CheckoutForm } from '@/lib/place-order';
import { readCheckoutDraft } from '@/lib/checkout-draft';
import { useCheckoutDraftSync } from '@/hooks/useCheckoutDraftSync';
import { CustomerPageRefreshButton } from '@/hooks/useAppRefresh';
import { usePaymentMethods } from '@/hooks/usePaymentMethods';

interface PromoApplied {
  code: string;
  discountPaisa: number;
  description?: string;
}

export default function CheckoutScreen() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { items, clear, displayTotalPaisa } = useCartStore();
  const { data: appConfig } = useAppConfig();

  const {
    accessToken,
    sessionLevel,
    customerName,
    customerPhone,
    defaultAddress,
    setCustomerProfile,
    setUser,
  } = useAuthStore();

  const { data: profile } = useQuery({
    queryKey: QK.profile,
    queryFn: () => api.get('/users/me').then((r) => r.data.user),
    enabled: Boolean(accessToken),
    staleTime: 60_000,
  });

  const { data: paymentMethodsData } = usePaymentMethods();
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'easypaisa' | 'jazzcash'>('cod');

  const restLat = appConfig?.restaurantLat ?? RESTAURANT_LAT;
  const restLng = appConfig?.restaurantLng ?? RESTAURANT_LNG;
  const maxRadiusKm = appConfig?.maxDeliveryRadiusKm ?? MAX_DELIVERY_RADIUS_KM;

  const [loading, setLoading] = useState(false);
  const initialDraft = useMemo(() => readCheckoutDraft(), []);
  const [markerPos, setMarkerPos] = useState<[number, number]>(() =>
    initialDraft?.lat && initialDraft?.lng ? [initialDraft.lat, initialDraft.lng] : [restLat, restLng],
  );
  const [locConfirmed, setLocConfirmed] = useState(() =>
    Boolean(initialDraft?.locConfirmed && initialDraft?.lat && initialDraft?.lng),
  );
  const [detectingGps, setDetectingGps] = useState(false);
  const [showGuestModal, setShowGuestModal] = useState(false);
  const [requireVerifiedModal, setRequireVerifiedModal] = useState(false);
  const [pendingValues, setPendingValues] = useState<CheckoutForm | null>(null);

  const [saveAddress, setSaveAddress] = useState(true);
  const [saveLabel, setSaveLabel] = useState<'Home' | 'Work' | 'Other'>('Home');

  const [promoInput, setPromoInput] = useState('');
  const [promoLoading, setPromoLoading] = useState(false);
  const [appliedPromo, setAppliedPromo] = useState<PromoApplied | null>(null);
  const [redeemPoints, setRedeemPoints] = useState(false);

  const idempotencyRef = useRef<{ key: string; sig: string }>({ key: uuidv4(), sig: '' });

  const subtotalPaisa = displayTotalPaisa();
  const {
    deliveryPaisa,
    promoDiscountPaisa,
    loyaltyEnabled,
    pointValuePaisa,
    maxRedeemPoints,
    loyaltyDiscountPaisa,
    totalWithDelivery,
  } = computeCheckoutPricing({
    subtotalPaisa,
    appConfig,
    appliedPromoDiscountPaisa: appliedPromo?.discountPaisa,
    availablePoints: profile?.loyaltyPointsBalance ?? 0,
    redeemPoints,
  });

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<CheckoutForm>({
    defaultValues: {
      customerName: initialDraft?.customerName || customerName || '',
      customerPhone: initialDraft?.customerPhone || customerPhone || '',
      addressLine: initialDraft?.addressLine || defaultAddress || '',
      landmark: initialDraft?.landmark || '',
      notes: initialDraft?.notes || '',
      lat: initialDraft?.lat ?? restLat,
      lng: initialDraft?.lng ?? restLng,
    },
  });

  const savedAddresses = useMemo<SavedAddress[]>(() => extractSavedAddresses(profile), [profile]);

  const { addressValue, currentLat, currentLng } = useCheckoutDraftSync({
    savedAddresses,
    locConfirmed,
    appliedPromoCode: appliedPromo?.code,
    watch,
    setValue,
    setMarkerPos,
    setLocConfirmed,
  });

  const distKm = useMemo(
    () => calculateHaversineDistanceKm(restLat, restLng, Number(currentLat) || restLat, Number(currentLng) || restLng),
    [restLat, restLng, currentLat, currentLng],
  );

  const etaEstimate = useMemo(
    () =>
      estimateDeliveryEtaMinutes({
        distanceKm: locConfirmed ? distKm : 2,
        basePrepMinutes: appConfig?.basePrepMinutes ?? 15,
        busyMode: appConfig?.busyMode ?? false,
        busyExtraMinutes: appConfig?.busyExtraMinutes ?? 15,
      }),
    [locConfirmed, distKm, appConfig],
  );

  useEffect(() => {
    if (items.length === 0) {
      navigate('/cart', { replace: true });
    }
  }, [items.length, navigate]);

  const setCoordinates = (lat: number, lng: number) => {
    setMarkerPos([lat, lng]);
    setValue('lat', lat);
    setValue('lng', lng);
    setLocConfirmed(true);
  };

  const handleUseMyLocation = async () => {
    setDetectingGps(true);
    try {
      const coords = await detectCheckoutGpsCoords();
      if (!coords) return;
      setCoordinates(coords.lat, coords.lng);
      if (!addressValue?.trim()) {
        setValue('addressLine', 'Current GPS Location');
      }
      toast.success('GPS location pinned');
    } finally {
      setDetectingGps(false);
    }
  };

  const handleFillSaved = (addr: SavedAddress) => {
    setValue('addressLine', addr.addressLine);
    setValue('landmark', addr.landmark || '');
    setCoordinates(addr.lat, addr.lng);
  };

  const handleApplyPromo = async () => {
    const code = promoInput.trim().toUpperCase();
    if (!code) return;
    setPromoLoading(true);
    try {
      const { data } = await api.post('/promos/validate', { code, subtotalPaisa });
      setAppliedPromo({ code: data.code, discountPaisa: data.discountPaisa, description: data.description });
      toast.success(`Promo ${data.code} applied!`);
    } catch (err: any) {
      setAppliedPromo(null);
      toast.error(err?.response?.data?.message ?? 'Invalid or expired promo code');
    } finally {
      setPromoLoading(false);
    }
  };

  const storeClosed = appConfig?.acceptingOrders === false;
  const minOrderPaisa = appConfig?.minOrderPaisa ?? 0;
  const belowMinOrder = minOrderPaisa > 0 && subtotalPaisa < minOrderPaisa;
  const outOfRadius = locConfirmed && distKm > maxRadiusKm;
  const phoneInputValue = watch('customerPhone') || '';
  const normalizedPreview = useMemo(
    () => (isValidPakistaniPhoneInput(phoneInputValue) ? normalizePakistaniPhone(phoneInputValue) : ''),
    [phoneInputValue],
  );

      const placeOrder = async (values: CheckoutForm, signedUser?: User) => {
        setLoading(true);
        try {
          const orderId = await submitCheckoutOrder({
            values,
            signedUser,
            items,
            paymentMethod,
            appliedPromoCode: appliedPromo?.code,
            redeemPoints,
            maxRedeemPoints,
            saveAddress,
            saveLabel,
            savedAddressesCount: savedAddresses.length,
            currentSessionLevel: sessionLevel ?? 'limited',
            idempotencyRef,
            setCustomerProfile,
            setUser,
            clearCart: clear,
            qc,
            onPhoneBusy: () => {
              setPendingValues(values);
              setRequireVerifiedModal(true);
              setShowGuestModal(true);
            },
          });
          if (orderId) {
            setPendingValues(null);
            navigate(`/orders/${orderId}/track`, { replace: true, state: { justPlaced: true } });
          }
        } finally {
          setLoading(false);
        }
      };

      const onSubmit = async (values: CheckoutForm) => {
        if (items.length === 0) return toast.error('Cart is empty');
        if (storeClosed) return toast.error(appConfig?.closedReason || 'Store is not accepting orders right now');
        if (belowMinOrder) return toast.error(`Minimum order is ${formatMoneyCompact(minOrderPaisa)}`);
        if (!locConfirmed) return toast.error('Please tap the map, drag the pin, or tap "Use my location"');

        const lat = Number(values.lat);
        const lng = Number(values.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
          return toast.error('Please select a valid delivery location on the map');
        }

        const dist = calculateHaversineDistanceKm(restLat, restLng, lat, lng);
        if (dist > maxRadiusKm) {
          return toast.error(`Selected location is outside our delivery area (${Math.round(dist)} km away, max is ${maxRadiusKm} km)`);
        }

        const store = useAuthStore.getState();
        const activePhone = store.sessionLevel === 'verified' ? store.user?.phone || store.customerPhone : store.customerPhone || '';
        const samePhone = Boolean(activePhone) && normalizePakistaniPhone(activePhone) === normalizePakistaniPhone(values.customerPhone.trim());

          if (!store.accessToken || !samePhone) {
            setRequireVerifiedModal(false);
            setPendingValues(values);
            setShowGuestModal(true);
            return;
          }

          await placeOrder(values, store.user ?? undefined);
        };

        if (items.length === 0) return null;

        return (
            <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', background: 'var(--bg)', color: 'var(--text)' }}>
              <ConnectionBanner />
                  <header style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '16px 20px', borderBottom: '1px solid var(--border)', background: 'var(--bg-surface)' }}>
                    <button onClick={() => navigate(-1)} style={{ width: 40, height: 40, borderRadius: '50%', background: 'none', border: 'none', display: 'grid', placeItems: 'center', color: 'var(--text)', cursor: 'pointer' }} aria-label="Back">
                      <Icon name="left" size={20} />
                    </button>
                    <div style={{ flex: 1 }}>
                      <h1 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>Checkout</h1>
                      <div style={{ fontSize: 12, color: 'var(--text-subtle)' }}>
                        Est. delivery {etaEstimate.totalMinutes} min · {appConfig?.restaurantName || 'FastFood'}
                      </div>
                    </div>
                    <CustomerPageRefreshButton />
                  </header>

                  <form onSubmit={handleSubmit(onSubmit)} style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                    <div className="app-container" style={{ flex: 1, overflowY: 'auto' }}>
                      <CheckoutEtaBanner minutes={etaEstimate.totalMinutes} />
          < CheckoutContactSection
            storeClosed={storeClosed}
                        appConfig={appConfig}
                        belowMinOrder={belowMinOrder}
                        minOrderPaisa={minOrderPaisa}
                        subtotalPaisa={subtotalPaisa}
                        register={register}
                        errors={errors}
                        normalizedPreview={normalizedPreview}
                      />
                      <CheckoutDeliverySection
                        savedAddresses={savedAddresses}
                        onFillSaved={handleFillSaved}
                        markerPos={markerPos}
                        onSelectCoords={setCoordinates}
                        detectingGps={detectingGps}
                        onUseMyLocation={() => void handleUseMyLocation()}
                        locConfirmed={locConfirmed}
                        outOfRadius={outOfRadius}
                        maxRadiusKm={maxRadiusKm}
                        distKm={distKm}
                        restLat={restLat}
                        restLng={restLng}
                        restaurantName={appConfig?.restaurantName || 'FastFood Kitchen'}
                        register={register}
                        errors={errors}
                        saveAddress={saveAddress}
                        onToggleSaveAddress={setSaveAddress}
                        saveLabel={saveLabel}
                        onSelectSaveLabel={setSaveLabel}
                      />
                      <CheckoutPromoLoyalty
                        promoInput={promoInput}
                        onChangePromoInput={setPromoInput}
                        appliedPromo={appliedPromo}
                        promoDiscountPaisa={promoDiscountPaisa}
                        promoLoading={promoLoading}
                        onApplyPromo={() => void handleApplyPromo()}
                        onRemovePromo={() => {
                          setAppliedPromo(null);
                          setPromoInput('');
                        }}
                    loyaltyEnabled={loyaltyEnabled}
                    maxRedeemPoints={maxRedeemPoints}
                    pointValuePaisa={pointValuePaisa}
                    redeemPoints={redeemPoints}
                    onToggleRedeem={setRedeemPoints}
          />
                    <CheckoutPaymentAndSummary
                      items={items}
                      appliedPromoCode={appliedPromo?.code}
                      promoDiscountPaisa={promoDiscountPaisa}
                      loyaltyDiscountPaisa={loyaltyDiscountPaisa}
                      deliveryPaisa={deliveryPaisa}
                      totalWithDelivery={totalWithDelivery}
                      enabledMethods={
                        paymentMethodsData?.onlinePaymentsEnabled ? paymentMethodsData.methods : ['cod']
                      }
                      selectedMethod={paymentMethod}
                      onSelectMethod={setPaymentMethod}
                    />
                  </div>

                  <CheckoutSubmitBar
                    loading={loading}
                    storeClosed={storeClosed}
                    belowMinOrder={belowMinOrder}
                    outOfRadius={outOfRadius}
                    totalWithDelivery={totalWithDelivery}
                  />
                </form>

                <GuestSignInModal
                  isOpen={showGuestModal}
                  phone={pendingValues?.customerPhone || watch('customerPhone') || ''}
                  name={pendingValues?.customerName || watch('customerName') || ''}
                    requireVerified = { requireVerifiedModal }
                    title = { requireVerifiedModal? 'Verify Phone to Place Order': 'Confirm Phone to Place Order' }
                    onClose = {() => {
                  setShowGuestModal(false);
                setRequireVerifiedModal(false);
        }}
                onSuccess={(signedUser) => {
                  if (pendingValues) void placeOrder(pendingValues, signedUser);
                }}
      />
            </div>
            );
}
