// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { FoodLoader } from './FoodLoader';

describe('FoodLoader (burger-stack loader)', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('announces an accessible status label and renders all five burger layers plus steam', () => {
    const { container } = render(<FoodLoader full label="Loading live tracking…" />);
    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-label')).toBe('Loading live tracking…');
    expect(status.className).toContain('ff-loader--full');
    expect(screen.getByText('Loading live tracking…')).toBeTruthy();
    expect(container.querySelectorAll('.ff-loader__layer')).toHaveLength(5);
    expect(container.querySelectorAll('.ff-loader__steam')).toHaveLength(3);
    expect(container.querySelector('.ff-loader__bar')).toBeTruthy();
  });

  it('rotates visual hints on an interval without changing the announced label', () => {
    vi.useFakeTimers();
    render(<FoodLoader hints={['Firing up the grill', 'Almost ready']} />);
    expect(screen.getByText('Firing up the grill')).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(1600);
    });
    expect(screen.getByText('Almost ready')).toBeTruthy();
    expect(screen.getByRole('status').getAttribute('aria-label')).toBe('Loading…');
  });

  it('compact sm variant hides hints and can drop the progress bar', () => {
    const { container } = render(<FoodLoader size="sm" showBar={false} />);
    expect(container.querySelector('.ff-loader--sm')).toBeTruthy();
    expect(container.querySelector('.ff-loader__hint')).toBeNull();
    expect(container.querySelector('.ff-loader__bar')).toBeNull();
  });
});
