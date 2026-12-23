import { useEffect, useRef } from 'react';
import type { UseFormSetValue, UseFormWatch } from 'react-hook-form';
import type { SavedAddress } from '@/store/auth.store';
import type { CheckoutForm } from '@/lib/place-order';
import { subscribeCheckoutDraft, writeCheckoutDraft } from '@/lib/checkout-draft';

export function useCheckoutDraftSync(opts: {
  savedAddresses: SavedAddress[];
  locConfirmed: boolean;
  appliedPromoCode?: string;
  watch: UseFormWatch<CheckoutForm>;
  setValue: UseFormSetValue<CheckoutForm>;
  setMarkerPos: (pos: [number, number]) => void;
  setLocConfirmed: (v: boolean) => void;
}) {
  const {
    savedAddresses,
    locConfirmed,
    appliedPromoCode,
    watch,
    setValue,
    setMarkerPos,
    setLocConfirmed,
  } = opts;

  const appliedSavedDefaultRef = useRef(false);
  useEffect(() => {
    if (appliedSavedDefaultRef.current || locConfirmed || savedAddresses.length === 0) return;
    const def = savedAddresses.find((a) => a.isDefault) ?? savedAddresses[0];
    if (def) {
      appliedSavedDefaultRef.current = true;
      setValue('addressLine', def.addressLine);
      if (def.landmark) setValue('landmark', def.landmark);
      setValue('lat', def.lat);
      setValue('lng', def.lng);
      setMarkerPos([def.lat, def.lng]);
      setLocConfirmed(true);
    }
  }, [savedAddresses, locConfirmed, setValue, setMarkerPos, setLocConfirmed]);

  const addressValue = watch('addressLine');
  const currentLat = watch('lat');
  const currentLng = watch('lng');
  const nameInputValue = watch('customerName');
  const landmarkValue = watch('landmark');
  const notesValue = watch('notes');

  useEffect(() => {
    writeCheckoutDraft({
      customerName: nameInputValue,
      customerPhone: watch('customerPhone'),
      addressLine: addressValue,
      landmark: landmarkValue,
      notes: notesValue,
      lat: currentLat,
      lng: currentLng,
      locConfirmed,
      promoCode: appliedPromoCode,
    });
  }, [
    nameInputValue,
    addressValue,
    landmarkValue,
    notesValue,
    currentLat,
    currentLng,
    locConfirmed,
    appliedPromoCode,
    watch,
  ]);

  useEffect(() => {
    return subscribeCheckoutDraft((draft) => {
      if (!draft) return;
      if (draft.addressLine !== undefined) setValue('addressLine', draft.addressLine);
      if (draft.landmark !== undefined) setValue('landmark', draft.landmark);
      if (draft.lat != null && draft.lng != null) {
        setMarkerPos([draft.lat, draft.lng]);
        setValue('lat', draft.lat);
        setValue('lng', draft.lng);
        if (draft.locConfirmed) setLocConfirmed(true);
      }
    });
  }, [setValue, setMarkerPos, setLocConfirmed]);

  return { addressValue, currentLat, currentLng };
}
