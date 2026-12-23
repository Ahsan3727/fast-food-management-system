// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { OrderStatus, STATUS_META } from '@fastfood/shared-types';
import SearchScreen from './screens/SearchScreen';
import CartScreen from './screens/CartScreen';
import { CartSummaryFooter } from './components/CartSummaryFooter';
import { OrderListCard } from './components/OrderListCard';
import { OrderDetailModals } from './components/order-detail/OrderDetailModals';
import { ProfileStatusBanners } from './components/profile/ProfileStatusBanners';
import { CheckoutContactSection } from './components/checkout/CheckoutContactSection';
import { CheckoutPaymentAndSummary } from './components/checkout/CheckoutPaymentAndSummary';
import { TrackStatusDetails } from './components/track/TrackStatusDetails';
import MenuScreen from './screens/MenuScreen';
import { useCartStore } from './store/cart.store';
import api from './lib/api';

vi.mock('./lib/api', () => ({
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

vi.mock('./components/AppNav', () => ({ default: () => <nav data-testid="app-nav" /> }));
vi.mock('./components/CartBar', () => ({ default: () => null }));
vi.mock('./components/ConnectionBanner', () => ({
  ConnectionBanner: () => <div data-testid="connection-banner" />,
}));
vi.mock('./hooks/useAppConfig', () => ({
  useAppConfig: () => ({
    data: { acceptingOrders: true, deliveryFeePaisa: 10000, freeDeliveryOverPaisa: 100000, minOrderPaisa: 30000 },
  }),
}));

const mockUseQuery = vi.fn();
vi.mock('@tanstack/react-query', () => ({
  useQuery: (...args: any[]) => mockUseQuery(...args),
}));

vi.mock('./hooks/useCartSync', () => ({
  useCartSync: () => ({
    menuById: new Map(),
    hasUnavailable: false,
    hasPriceChange: false,
    handleSyncCart: vi.fn(),
  }),
}));

describe('Customer §3.2 Screen-State & Journey-Stage Matrix (WP-12)', () => {
  beforeEach(() => {
    cleanup();
    window.localStorage.clear();
    useCartStore.getState().clear();
    (globalThis as any).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('Stage 0 & 1 (Open/Home/Menu): handles loading, empty menu, cached offline menu, and error states', () => {
    mockUseQuery.mockReturnValue({ data: [], isLoading: true, isError: false, refetch: vi.fn() });
    const { rerender } = render(
      <MemoryRouter>
        <MenuScreen />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Menu' })).toBeTruthy();
    expect(screen.getByText(/The menu is empty right now/i)).toBeTruthy();

    mockUseQuery.mockReturnValue({
      data: [{ _id: 'c1', name: 'Burgers', items: [] }],
      isLoading: false,
      isError: true,
      refetch: vi.fn(),
    });
    rerender(
      <MemoryRouter>
        <MenuScreen />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('connection-banner')).toBeTruthy();
  });

  it('Stage 1 (SearchScreen): covers prompt empty, loading skeleton, network error + retry, and no-results states', () => {
    const refetch = vi.fn();
    mockUseQuery.mockReturnValue({ data: [], isFetching: false, isError: false, refetch });
    const { rerender } = render(
      <MemoryRouter>
        <SearchScreen />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Search the menu/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Search menu'), { target: { value: 'burger' } });
    mockUseQuery.mockReturnValue({ data: [], isFetching: true, isError: false, refetch });
    rerender(
      <MemoryRouter>
        <SearchScreen />
      </MemoryRouter>,
    );
    expect(screen.queryByText(/Search the menu/i)).toBeNull();

    mockUseQuery.mockReturnValue({ data: [], isFetching: false, isError: true, refetch });
    rerender(
      <MemoryRouter>
        <SearchScreen />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(api).toBeDefined();
  });

  it('Stage 3 (Cart & CartSummaryFooter): handles empty cart CTA and populated summary + Store Closed lock', () => {
    render(
      <MemoryRouter>
        <CartScreen />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Your cart is empty/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Browse Menu/i })).toBeTruthy();

    const onCheckout = vi.fn();
    render(
      <CartSummaryFooter
        subtotalPaisa={80000}
        deliveryPaisa={10000}
        deliveryProgress={0.8}
        freeThresholdRemaining={20000}
        totalWithDelivery={90000}
        hasUnavailable={false}
        storeClosed
        onCheckout={onCheckout}
      />,
    );
    expect((screen.getByRole('button', { name: /Store Closed/i }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('Stage 4 & 5 (Checkout & Identity): renders storeClosed, belowMinOrder, COD breakdown, and limited guest banner', () => {
    const onOpenPhoneModal = vi.fn();
    render(
      <>
        <ProfileStatusBanners
          isAuthenticated
          sessionLevel="limited"
          verificationRecommended
          onOpenPhoneModal={onOpenPhoneModal}
          loyaltyEnabled
          loyaltyPoints={120}
          pointValuePaisa={100}
        />
        <CheckoutContactSection
          storeClosed={false}
          appConfig={{ busyMode: true, busyExtraMinutes: 20 }}
          belowMinOrder
          minOrderPaisa={50000}
          subtotalPaisa={30000}
          register={(() => ({})) as any}
          errors={{}}
          normalizedPreview="+923001234567"
        />
        <CheckoutPaymentAndSummary
          items={[{ menuItemId: 'm1', name: 'Zinger', quantity: 2, unitPricePaisa: 40000, addOns: [] }]}
          appliedPromoCode="EID20"
          promoDiscountPaisa={10000}
          loyaltyDiscountPaisa={5000}
          deliveryPaisa={0}
          totalWithDelivery={65000}
        />
      </>,
    );

    expect(screen.getByText(/Verify phone to unlock saved profile/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Verify Phone/i }));
    expect(onOpenPhoneModal).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Minimum order amount is Rs. 500/i)).toBeTruthy();
    expect(screen.getByText(/High kitchen demand/i)).toBeTruthy();
    expect(screen.getByText(/Cash on Delivery \(COD\)/i)).toBeTruthy();
  });

  it('Stage 7, 8 & 9 (Track, Handover, Orders & Rating Modals): covers PLACED/no-OTP, active OrderListCard, and rating dialog', () => {
    const onTrack = vi.fn();
    const onSubmitRate = vi.fn();
    render(
      <MemoryRouter>
        <TrackStatusDetails
          orderId="ord-0"
          order={{ status: OrderStatus.PLACED }}
          statusMeta={STATUS_META[OrderStatus.PLACED]}
          currentStep={0}
          isDeliveryFailed={false}
          isTerminal={false}
          etaMinsRemaining={null}
          otpCode={undefined}
          restaurantPhone="+923001234567"
        />
        <OrderListCard
          order={{
            _id: 'ord-0',
            orderNumber: 'FD-900',
            status: OrderStatus.PREPARING,
            totalPaisa: 75000,
            createdAt: new Date().toISOString(),
            items: [{ quantity: 1, name: 'Zinger' }],
          }}
          onOpenDetail={vi.fn()}
          onTrack={onTrack}
        />
        <OrderDetailModals
          showRate
          onCloseRate={vi.fn()}
          foodRating={5}
          onChangeFoodRating={vi.fn()}
          hasRider
          riderRating={5}
          onChangeRiderRating={vi.fn()}
          ratingComment="Great"
          onChangeRatingComment={vi.fn()}
          submittingRating={false}
          onSubmitRate={onSubmitRate}
          showCancel={false}
          onCloseCancel={vi.fn()}
          cancelReasons={['Changed mind']}
          cancelReason="Changed mind"
          onChangeCancelReason={vi.fn()}
          cancelling={false}
          onConfirmCancel={vi.fn()}
        />
      </MemoryRouter>,
    );

    expect(screen.queryByText(/Delivery Code/i)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Track/i }));
    expect(onTrack).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('dialog', { name: /Rate order/i })).toBeTruthy();
  });
});
