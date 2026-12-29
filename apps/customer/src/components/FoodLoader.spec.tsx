// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { FoodLoader } from './FoodLoader';

function mockMatchMedia(reduced: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('prefers-reduced-motion: reduce') ? reduced : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe('FoodLoader (gourmet burger-stack loader)', () => {
  beforeEach(() => {
    mockMatchMedia(false);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('links accessible label via aria-labelledby and renders 5 layers, aura, steam, and bar', () => {
    const { container } = render(<FoodLoader full brandMark label="Loading live tracking…" />);
    const status = screen.getByRole('status', { name: 'Loading live tracking…' });
    expect(status.getAttribute('aria-busy')).toBe('true');
    expect(status.getAttribute('aria-labelledby')).toBeTruthy();
    expect(status.className).toContain('ff-loader--full');
    expect(status.className).not.toContain('ff-loader--delayed');
    expect(screen.getByText('FastFood')).toBeTruthy();
    expect(container.querySelector('.ff-loader__aura')).toBeTruthy();
    expect(container.querySelectorAll('.ff-loader__layer')).toHaveLength(5);
    expect(container.querySelectorAll('.ff-loader__steam')).toHaveLength(3);
    expect(container.querySelector('.ff-loader__bar')).toBeTruthy();
  });

  it('rotates visual hints and surfaces slowHint when slowAfterMs elapses', () => {
    vi.useFakeTimers();
    render(
      <FoodLoader
        fill
        delayed
        hints={['Firing up the grill', 'Almost ready']}
        slowAfterMs={5000}
        slowHint="Still connecting — hang tight…"
      />,
    );
    const status = screen.getByRole('status', { name: 'Loading…' });
    expect(status.className).toContain('ff-loader--fill');
    expect(status.className).toContain('ff-loader--delayed');
    expect(screen.getByText('Firing up the grill')).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(2400);
    });
    expect(screen.getByText('Almost ready')).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(2600);
    });
    expect(screen.getByText('Still connecting — hang tight…')).toBeTruthy();
  });

  it('pauses hint rotation when prefers-reduced-motion is active', () => {
    mockMatchMedia(true);
    vi.useFakeTimers();
    render(<FoodLoader hints={['First hint', 'Second hint']} slowAfterMs={0} />);
    expect(screen.getByText('First hint')).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(4800);
    });
    expect(screen.getByText('First hint')).toBeTruthy();
    expect(screen.queryByText('Second hint')).toBeNull();
  });

  it('compact sm variant hides brand mark, hints, and optional bar', () => {
    const { container } = render(<FoodLoader size="sm" brandMark showBar={false} />);
    expect(container.querySelector('.ff-loader--sm')).toBeTruthy();
    expect(container.querySelector('.ff-loader__brand')).toBeNull();
    expect(container.querySelector('.ff-loader__hint')).toBeNull();
    expect(container.querySelector('.ff-loader__bar')).toBeNull();
  });
});
