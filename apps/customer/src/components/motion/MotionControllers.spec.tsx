// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { CartFlyController } from './CartFlyController';
import { OrderPlacedCelebration } from './OrderPlacedCelebration';
import { RouteStage } from './RouteStage';
import { useCartStore } from '@/store/cart.store';

function RouteHarness() {
  const navigate = useNavigate();
  return (
    <RouteStage>
      <button type="button" onClick={() => navigate('/menu')}>
        Go Menu
      </button>
    </RouteStage>
  );
}

describe('Customer Motion & Lottie-Style Controllers', () => {
  beforeEach(() => {
    cleanup();
    useCartStore.getState().clear();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: () => ({ matches: false }),
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('renders OrderPlacedCelebration SVG status and unmounts after completion', () => {
    vi.useFakeTimers();
    const onDone = vi.fn();
    render(<OrderPlacedCelebration onDone={onDone} />);

    expect(screen.getByRole('status', { name: 'Order placed' })).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(1700);
    });
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('status', { name: 'Order placed' })).toBeNull();
  });

  it('tracks cart item increments in CartFlyController without throwing', () => {
    render(
      <MemoryRouter initialEntries={['/menu']}>
        <CartFlyController />
        <button type="button" data-cart-target="true">
          Cart Target
        </button>
      </MemoryRouter>,
    );

    act(() => {
      useCartStore.getState().addItem({
        menuItemId: 'm1',
        name: 'Zinger',
        emoji: '🍔',
        unitPricePaisa: 50000,
        quantity: 1,
        addOns: [],
      });
    });

    expect(useCartStore.getState().totalItems()).toBe(1);
  });

  it('handles directional RouteStage transitions safely', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <RouteHarness />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Go Menu' }));
    expect(screen.getByRole('button', { name: 'Go Menu' })).toBeTruthy();
  });
});
