// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RiderOrderDetailsCard } from './RiderOrderDetailsCard';

describe('RiderOrderDetailsCard Stage Matrix', () => {
  const sampleOrder = {
    _id: 'o1',
    orderNumber: 'FD-1050',
    totalPaisa: 85000,
    notes: 'Ring bell twice',
    items: [{ quantity: 2, name: 'Zinger Burger', sizeLabel: 'Large' }],
    customer: { name: 'Ali', phone: '+923001234567' },
    deliveryAddress: { addressLine: 'Street 5, Chiniot', landmark: 'Near Park' },
  };

  it('shows restaurant pickup checklist before PICKED_UP and COD cash input when PICKED_UP', () => {
    const { rerender } = render(
      <RiderOrderDetailsCard
        order={sampleOrder}
        isPickedUp={false}
        restName="FastFood Chiniot"
        restAddress="Sargodha Rd"
        otpInput=""
        onChangeOtp={vi.fn()}
        otpError={null}
        delivering={false}
        cashCollected="850"
        onChangeCash={vi.fn()}
        cashMismatch={false}
      />,
    );

    expect(screen.getByText(/Pickup Location/i)).toBeTruthy();
    expect(screen.getByText(/2x Zinger Burger/i)).toBeTruthy();
    expect(screen.getByText(/Ring bell twice/i)).toBeTruthy();

    rerender(
      <RiderOrderDetailsCard
        order={sampleOrder}
        isPickedUp
        restName="FastFood Chiniot"
        restAddress="Sargodha Rd"
        otpInput="123456"
        onChangeOtp={vi.fn()}
        otpError={null}
        delivering={false}
        cashCollected="500"
        onChangeCash={vi.fn()}
        cashMismatch
      />,
    );

    expect(screen.getByText(/Cash to Collect/i)).toBeTruthy();
    expect(screen.getByText(/Differs from expected/i)).toBeTruthy();
  });
});
