// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { HomeHeroBanner } from './HomeHeroBanner';

describe('HomeHeroBanner', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders featured headline, restaurant badge, explore CTA, and interactive burger', () => {
    const onExplore = vi.fn();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: () => ({ matches: false }),
    });

    render(<HomeHeroBanner restaurantName="Ember Grill" onExplore={onExplore} />);

    expect(screen.getByText('Ember Grill')).toBeTruthy();
    expect(screen.getByText(/Hot\. Fresh\./i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Explore Menu/i }));
    expect(onExplore).toHaveBeenCalledTimes(1);

    const burgerBtn = screen.getByRole('button', { name: /Animate signature burger/i });
    fireEvent.click(burgerBtn);
    expect(burgerBtn).toBeTruthy();
  });
});
