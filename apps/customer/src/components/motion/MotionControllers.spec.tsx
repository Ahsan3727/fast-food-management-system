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
    document.querySelectorAll('.ff-fly-orb,.ff-fly-spark,.ff-bag-ripple,.ff-bag-plus').forEach((n) => n.remove());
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

  it('launches slow-motion parabolic fly-to-bag orb, spark trail, and bag catch on cart increment', () => {
    const animateCalls: Array<{ cls: string; duration?: number }> = [];
    let orbAnimObj: { onfinish: (() => void) | null } | null = null;

    HTMLElement.prototype.animate = function (_kf: any, opts?: any) {
      animateCalls.push({ cls: this.className, duration: opts?.duration });
      const anim: any = { onfinish: null, oncancel: null };
      if (this.className.includes('ff-fly-orb')) orbAnimObj = anim;
      return anim;
    };

    const rafQueue: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb);
      return rafQueue.length;
    });

    render(
      <MemoryRouter initialEntries={['/menu']}>
        <CartFlyController />
        <button type="button" data-cart-bag="true">
          Cart Bag
        </button>
        <button type="button">Add Item</button>
      </MemoryRouter>,
    );

    const bagBtn = screen.getByRole('button', { name: 'Cart Bag' });
    const addBtn = screen.getByRole('button', { name: 'Add Item' });
    const mockRect = { left: 260, top: 24, right: 304, bottom: 68, width: 44, height: 44 };
    const addRect = { left: 80, top: 420, right: 120, bottom: 460, width: 40, height: 40 };
    bagBtn.getClientRects = () => [mockRect] as any;
    bagBtn.getBoundingClientRect = () => mockRect as any;
    addBtn.getBoundingClientRect = () => addRect as any;

    fireEvent.pointerDown(addBtn);
    act(() => {
      useCartStore.getState().addItem({
        menuItemId: 'm1',
        name: 'Zinger',
        emoji: '🍔',
        unitPricePaisa: 50000,
        quantity: 2,
        addOns: [],
      });
    });

    // Flush double rAF layout stabilization
    act(() => {
      while (rafQueue.length > 0) rafQueue.shift()?.(performance.now());
    });

    const orbCall = animateCalls.find((c) => c.cls === 'ff-fly-orb');
    expect(orbCall?.duration).toBeGreaterThanOrEqual(1000);
    expect(document.querySelectorAll('.ff-fly-spark').length).toBe(5);
    expect(document.querySelector('.ff-fly-badge')?.textContent).toBe('+2');

    // Finish orb flight -> bag ripple, +2 float, and bag catch wobble trigger
    act(() => {
      orbAnimObj?.onfinish?.();
    });
    expect(document.querySelector('.ff-bag-ripple')).toBeTruthy();
    expect(document.querySelector('.ff-bag-plus')?.textContent).toBe('+2');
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
