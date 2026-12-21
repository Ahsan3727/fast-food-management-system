import { create } from 'zustand';

export interface PendingDispatchOffer {
  orderId: string;
  orderNumber: string;
  totalPaisa: number;
  restaurantAddress?: string;
  restaurantLat?: number;
  restaurantLng?: number;
  dropArea?: string;
  deliveryAddress?: {
    addressLine: string;
    landmark?: string;
    lat?: number;
    lng?: number;
  };
  pickupDistance?: string;
  dropoffDistance?: string;
}

interface DispatchState {
  pendingOffer: PendingDispatchOffer | null;
  setPendingOffer: (offer: PendingDispatchOffer | null) => void;
  clearIfOrder: (orderId?: string) => void;
}

export const useDispatchStore = create<DispatchState>((set) => ({
  pendingOffer: null,
  setPendingOffer: (pendingOffer) => set({ pendingOffer }),
  clearIfOrder: (orderId) =>
    set((state) => {
      if (!state.pendingOffer) return state;
      if (!orderId || state.pendingOffer.orderId === orderId) {
        return { pendingOffer: null };
      }
      return state;
    }),
}));
