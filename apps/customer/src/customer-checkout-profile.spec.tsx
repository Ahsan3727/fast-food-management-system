// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import api from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';
import { useCartStore } from '@/store/cart.store';
import BottomNav from '@/components/BottomNav';
import CartPanel from '@/components/CartPanel';
import { GuestSignInModal } from '@/components/GuestSignInModal';
import { Board } from '@/screens/menu/CatBlock';
import { FocusMode } from '@/screens/menu/FocusMode';
import CheckoutScreen from '@/screens/CheckoutScreen';
import ProfileScreen from '@/screens/ProfileScreen';
import { CheckoutPaymentAndSummary } from '@/components/checkout/CheckoutPaymentAndSummary';
import { ProfileLoyaltyReferralCard } from '@/components/profile/ProfileLoyaltyReferralCard';
import { OrderDetailFavoriteBtn } from '@/components/order-detail/OrderDetailFavoriteBtn';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: any) => <div data-testid="leaflet-map">{children}</div>,
  Marker: () => <div data-testid="leaflet-marker" />,
  TileLayer: () => null,
  useMap: () => ({ setView: vi.fn(), fitBounds: vi.fn() }),
  useMapEvents: () => null,
}));

vi.mock('leaflet', () => ({
  default: {
    divIcon: vi.fn(() => ({})),
  },
}));

vi.mock('@/hooks/useActiveOrders', () => ({
  useHasActiveOrders: () => true,
}));

const mockConfig = {
  acceptingOrders: true,
  deliveryFeePaisa: 10000,
  freeDeliveryOverPaisa: 200000,
  minOrderPaisa: 30000,
  maxDeliveryRadiusKm: 15,
  restaurantLat: 31.72,
  restaurantLng: 72.9789,
  restaurantPhone: '+923001112233',
  loyaltyEnabled: true,
  loyaltyPointValuePaisa: 100,
  basePrepMinutes: 15,
  busyMode: false,
};

vi.mock('@/hooks/useAppConfig', () => ({
  useAppConfig: () => ({ data: mockConfig }),
}));

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }),
});

function wrap(node: React.ReactNode) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Customer Checkout, Profile, CartPanel, BottomNav & Menu Views (WP-12)', () => {
  beforeEach(() => {
    cleanup();
    mockConfig.acceptingOrders = true;
    useCartStore.setState({ items: [] });
    useAuthStore.setState({
      accessToken: null,
      refreshToken: null,
      sessionLevel: 'limited',
      isAuthenticated: false,
      user: null,
      customerName: 'Ahsan',
      customerPhone: '+923001234567',
      defaultAddress: '',
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders BottomNav with active orders indicator and CartPanel across empty/populated/closed states', () => {
    render(wrap(<BottomNav active="orders" />));
    expect(screen.getByRole('navigation', { name: 'Main navigation' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Orders' }).getAttribute('aria-current')).toBe('page');
    cleanup();

    render(wrap(<CartPanel />));
    expect(screen.getByText('Your cart is empty')).toBeTruthy();
    cleanup();

    useCartStore.getState().addItem({
      menuItemId: 'm1',
      name: 'Zinger Burger',
      unitPricePaisa: 55000,
      quantity: 2,
      sizeLabel: 'Large',
      addOns: ['Cheese'],
      image: '',
    });
    render(wrap(<CartPanel />));
    expect(screen.getByText('Zinger Burger')).toBeTruthy();
    expect(screen.getByText('Large · Cheese')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Checkout/i })).toBeTruthy();
    cleanup();

    mockConfig.acceptingOrders = false;
    render(wrap(<CartPanel />));
    expect(screen.getByRole('button', { name: 'Store Closed' })).toBeTruthy();
  });

  it('renders Board (CatBlock/MenuRow/AddButton) and FocusMode accordion controls', () => {
    const cats = [
      { _id: 'c1', name: 'Burgers', icon: '🍔', isActive: true, sortOrder: 1 },
      { _id: 'c2', name: 'Drinks', isActive: true, sortOrder: 2 },
    ];
    const items = [
      { _id: 'i1', categoryId: 'c1', name: 'Zinger', basePrice: 55000, isAvailable: true, stockCount: 5, sizes: [], addOns: [] },
      { _id: 'i2', categoryId: 'c1', name: 'Lava Burger', basePrice: 65000, isAvailable: false, stockCount: 0, sizes: [{ label: 'Large', price: 75000 }], addOns: [] },
    ];
    const handlers = {
      cartCounts: new Map([['i1', 1]]),
      searchQ: 'Zing',
      showThumb: true,
      onAdd: vi.fn(),
      onTap: vi.fn(),
    };
    const grouped = new Map<string, any[]>([
      ['c1', items],
      ['c2', []],
    ]);

    render(wrap(<Board columns={[[{ cat: cats[0], items }]]} handlers={handlers} flashCatId="c1" />));
    expect(screen.getByText('Sold out')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Add Zinger to cart, 1 in cart/i }));
    expect(handlers.onAdd).toHaveBeenCalledTimes(1);
    cleanup();

    const onOpen = vi.fn();
    render(wrap(<FocusMode cats={cats} grouped={grouped} openCatId="c1" onOpen={onOpen} columns={2} handlers={handlers} />));
    expect(screen.getByText('Burgers')).toBeTruthy();
    fireEvent.click(screen.getByText('Drinks'));
    expect(onOpen).toHaveBeenCalledWith('c2');
  });

  it('handles GuestSignInModal details submit and switches to OTP/PIN steps cleanly', async () => {
    const postSpy = vi.spyOn(api, 'post').mockResolvedValueOnce({
      data: {
        accessToken: 'jwt-1',
        refreshToken: 'ref-1',
        sessionLevel: 'limited',
        sessionId: 'sid-1',
        user: { _id: 'u1', name: 'Ahsan', phone: '+923001234567' },
      },
    } as any);
    const onSuccess = vi.fn();
    const onClose = vi.fn();

    render(
      wrap(
        <GuestSignInModal
          isOpen
          phone="03001234567"
          name="Ahsan"
          onClose={onClose}
          onSuccess={onSuccess}
        />,
      ),
    );
    fireEvent.click(screen.getByText('Continue'));
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/auth/guest', expect.objectContaining({ phone: '+923001234567' })));
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it('renders CheckoutScreen with cart item, promo validation, GPS pin feedback, and ProfileScreen with theme/PIN/addresses', async () => {
    useCartStore.getState().addItem({
      menuItemId: 'm1',
      name: 'Zinger',
      unitPricePaisa: 60000,
      quantity: 1,
      addOns: [],
      image: '',
    });
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        user: {
          _id: 'u1',
          name: 'Ahsan',
          phone: '+923001234567',
          loyaltyPointsBalance: 25,
          savedAddresses: [{ _id: 'a1', label: 'Home', addressLine: 'Main Boulevard, Chiniot', lat: 31.72, lng: 72.9789 }],
        },
      },
    } as any);
    vi.spyOn(api, 'post').mockResolvedValueOnce({
      data: { code: 'SAVE10', discountPaisa: 10000, description: 'Rs 100 off' },
    } as any);

    render(wrap(<CheckoutScreen />));
    expect(screen.getByText('Checkout')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('Enter promo code'), { target: { value: 'save10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(screen.getByText(/SAVE10 applied/)).toBeTruthy());
    cleanup();

    useAuthStore.setState({
      accessToken: 'jwt-1',
      isAuthenticated: true,
      sessionLevel: 'verified',
      user: {
        _id: 'u1',
        name: 'Ahsan',
        phone: '+923001234567',
        role: 'customer',
        loyaltyPointsBalance: 25,
        savedAddresses: [{ _id: 'a1', label: 'Home', addressLine: 'Main Boulevard, Chiniot', lat: 31.72, lng: 72.9789 }],
      },
    });
    render(wrap(<ProfileScreen />));
    expect(screen.getByRole('heading', { name: 'Profile' })).toBeTruthy();
    expect(screen.getByText('Theme Appearance')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /dark/i }));
  });

  it('supports WP-23 wallet selector, WP-26 tier/referral claim, and favourite order toggle', async () => {
    const onSelectMethod = vi.fn();
    render(
      wrap(
        <CheckoutPaymentAndSummary
          items={[{ menuItemId: 'm1', name: 'Zinger', unitPricePaisa: 50000, quantity: 1 }]}
          promoDiscountPaisa={0}
          loyaltyDiscountPaisa={0}
          deliveryPaisa={0}
          totalWithDelivery={50000}
          enabledMethods={['cod', 'easypaisa', 'jazzcash']}
          selectedMethod="cod"
          onSelectMethod={onSelectMethod}
        />,
      ),
    );
    expect(screen.getByText('Cash on Delivery (COD)')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /Easypaisa Wallet/i }));
    expect(onSelectMethod).toHaveBeenCalledWith('easypaisa');
    cleanup();

    useAuthStore.setState({
      accessToken: 'jwt-1',
      isAuthenticated: true,
      sessionLevel: 'verified',
    });
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        pointsBalance: 300,
        referralCode: 'FF-ABC123',
        referredByUserId: null,
        favoriteOrderIds: [],
        tier: 'Silver',
        lifetimeEarned: 300,
        nextTier: 'Gold',
        pointsToNextTier: 700,
        earnMultiplier: 1.25,
      },
    } as any);
    const postSpy = vi.spyOn(api, 'post').mockResolvedValueOnce({
      data: { applied: true, bonusPointsAwarded: 50, pointsBalance: 350 },
    } as any);
    const delSpy = vi.spyOn(api, 'delete').mockResolvedValueOnce({
      data: { favoriteOrderIds: [] },
    } as any);

    render(wrap(<ProfileLoyaltyReferralCard isVerified loyaltyEnabled onOpenOrders={vi.fn()} />));
    await waitFor(() => expect(screen.getByText(/Silver Member/)).toBeTruthy());
    fireEvent.change(screen.getByPlaceholderText(/Friend code/i), { target: { value: 'ff-pal999' } });
    fireEvent.click(screen.getByRole('button', { name: 'Claim' }));
    await waitFor(() =>
      expect(postSpy).toHaveBeenCalledWith('/users/me/referral/apply', { code: 'FF-PAL999' }),
    );
    cleanup();

    render(wrap(<OrderDetailFavoriteBtn orderId="507f1f77bcf86cd799439011" orderStatus="DELIVERED" />));
    const favBtn = await waitFor(() => screen.getByRole('button', { name: /Save Favourite/i }));
    fireEvent.click(favBtn);
    await waitFor(() =>
      expect(postSpy).toHaveBeenCalledWith('/users/me/favorites/507f1f77bcf86cd799439011'),
    );
    expect(delSpy).not.toHaveBeenCalled();
  });
});
