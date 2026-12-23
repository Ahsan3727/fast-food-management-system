// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, renderHook, screen, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CartBar from './components/CartBar';
import { ProfileAddressesSection } from './components/profile/ProfileAddressesSection';
import { OrderDetailItemsSection } from './components/order-detail/OrderDetailItemsSection';
import { detectCheckoutGpsCoords } from './lib/checkout-gps';
import { useCartSync } from './hooks/useCartSync';
import { useCartStore } from './store/cart.store';

vi.mock('react-hot-toast', () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('@tanstack/react-query', () => ({
  useQuery: vi.fn(() => ({
    data: [
      {
        _id: 'm1',
        name: 'Zinger',
        isAvailable: true,
        stockCount: 5,
        basePrice: 55000,
        sizes: [{ label: 'Large', price: 70000 }],
        addOns: [{ label: 'Cheese', price: 5000 }],
      },
      { _id: 'm2', name: 'Old Shake', isAvailable: false, stockCount: 0, basePrice: 30000 },
    ],
  })),
}));

describe('Customer Components, Saved Addresses & Cart Sync Hook (WP-12)', () => {
  beforeEach(() => {
    cleanup();
    useCartStore.getState().clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders CartBar when items exist and stays hidden when cart is empty', () => {
    const { container, rerender } = render(
      <MemoryRouter>
        <CartBar />
      </MemoryRouter>,
    );
    expect(container.innerHTML).toBe('');

    act(() => {
      useCartStore.getState().addItem({
        menuItemId: 'm1',
        name: 'Zinger',
        unitPricePaisa: 55000,
        quantity: 2,
        addOns: [],
      });
    });

    rerender(
      <MemoryRouter>
        <CartBar />
      </MemoryRouter>,
    );
    expect(screen.getByText(/2 items/i)).toBeTruthy();
    expect(screen.getByText(/View Cart/i)).toBeTruthy();
  });

  it('renders ProfileAddressesSection and enforces verified-only edit controls', () => {
    const onStartEdit = vi.fn();
    const onDelete = vi.fn();
    render(
      <ProfileAddressesSection
        savedAddresses={[
          { id: 'a1', label: 'Home', addressLine: 'Street 1, Chiniot', lat: 31.72, lng: 72.98, isDefault: true },
        ]}
        sessionLevel="verified"
        editingAddr={null}
        addrLabel="Home"
        addrLine=""
        addrLandmark=""
        onStartEdit={onStartEdit}
        onCancelEdit={vi.fn()}
        onChangeLabel={vi.fn()}
        onChangeLine={vi.fn()}
        onChangeLandmark={vi.fn()}
        onSaveAddress={vi.fn()}
        onDeleteAddress={onDelete}
      />,
    );

    fireEvent.click(screen.getByLabelText('Edit address'));
    expect(onStartEdit).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByLabelText('Delete address'));
    expect(onDelete).toHaveBeenCalledWith('a1');
  });

  it('renders OrderDetailItemsSection breakdown with promo, loyalty, and free delivery', () => {
    render(
      <OrderDetailItemsSection
        order={{
          discountPaisa: 10000,
          promoCode: 'SAVE100',
          loyaltyDiscountPaisa: 5000,
          totalPaisa: 85000,
          items: [
            {
              name: 'Zinger',
              quantity: 2,
              sizeLabel: 'Large',
              addOns: ['Cheese'],
              lineTotalPaisa: 100000,
            },
          ],
        }}
        itemsTotal={100000}
        deliveryFee={0}
      />,
    );

    expect(screen.getByText(/Zinger × 2/i)).toBeTruthy();
    expect(screen.getByText(/SAVE100/i)).toBeTruthy();
    expect(screen.getByText('FREE')).toBeTruthy();
  });

  it('detects live price changes / unavailable items via useCartSync and detects browser GPS', async () => {
    act(() => {
      useCartStore.getState().addItem({
        menuItemId: 'm1',
        name: 'Zinger',
        sizeLabel: 'Large',
        addOns: ['Cheese'],
        unitPricePaisa: 50000,
        quantity: 2,
      });
      useCartStore.getState().addItem({
        menuItemId: 'm2',
        name: 'Old Shake',
        unitPricePaisa: 30000,
        quantity: 1,
        addOns: [],
      });
    });

    const { result } = renderHook(() => useCartSync());
    expect(result.current.hasUnavailable).toBe(true);
    expect(result.current.hasPriceChange).toBe(true);

    act(() => {
      result.current.handleSyncCart();
    });
    expect(useCartStore.getState().items).toHaveLength(1);
    expect(useCartStore.getState().items[0].unitPricePaisa).toBe(75000);

    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (ok: (p: any) => void) =>
          ok({ coords: { latitude: 31.7205, longitude: 72.979 } }),
      },
    });
    await expect(detectCheckoutGpsCoords()).resolves.toEqual({ lat: 31.7205, lng: 72.979 });
  });
});
