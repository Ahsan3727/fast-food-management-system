// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { OrderStatus, STATUS_META } from '@fastfood/shared-types';
import { TrackStatusDetails } from './TrackStatusDetails';

describe('TrackStatusDetails Stage Matrix', () => {
  it('renders OTP card when PICKED_UP and open cash exception warning', () => {
    render(
      <MemoryRouter>
        <TrackStatusDetails
          orderId="ord-1"
          order={{
            status: OrderStatus.PICKED_UP,
            cashException: { status: 'open', expectedPaisa: 120000, offeredPaisa: 100000 },
          }}
          statusMeta={STATUS_META[OrderStatus.PICKED_UP]}
          currentStep={4}
          isDeliveryFailed={false}
          isTerminal={false}
          etaMinsRemaining={12}
          otpCode="482910"
          restaurantPhone="+923001234567"
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('482910')).toBeTruthy();
    expect(screen.getByText(/Pending Restaurant Confirmation/i)).toBeTruthy();
    expect(screen.getByText(/~12 min/i)).toBeTruthy();
    expect(screen.getByLabelText('Delivery scooter progress')).toBeTruthy();
  });

  it('renders non-terminal DELIVERY_FAILED banner with restaurant phone link', () => {
    render(
      <MemoryRouter>
        <TrackStatusDetails
          orderId="ord-2"
          order={{ status: OrderStatus.DELIVERY_FAILED, failureReason: 'Phone unreachable' }}
          statusMeta={STATUS_META[OrderStatus.DELIVERY_FAILED]}
          currentStep={4}
          isDeliveryFailed
          isTerminal={false}
          etaMinsRemaining={null}
          restaurantPhone="+923001112233"
        />
      </MemoryRouter>,
    );

    expect(screen.getByText(/Delivery Attempt Delayed/i)).toBeTruthy();
    expect(screen.getByText(/Call Restaurant \(\+923001112233\)/i)).toBeTruthy();
  });

  it('renders REJECTED terminal banner with support phone CTA and DELIVERED receipt CTA', () => {
    const { rerender } = render(
      <MemoryRouter>
        <TrackStatusDetails
          orderId="ord-3"
          order={{ status: OrderStatus.REJECTED, rejectionReason: 'Out of stock' }}
          statusMeta={STATUS_META[OrderStatus.REJECTED]}
          currentStep={1}
          isDeliveryFailed={false}
          isTerminal
          etaMinsRemaining={null}
          restaurantPhone="+923001112233"
        />
      </MemoryRouter>,
    );

    expect(screen.getByText(/Call Support \(\+923001112233\)/i)).toBeTruthy();

    rerender(
      <MemoryRouter>
        <TrackStatusDetails
          orderId="ord-3"
          order={{ status: OrderStatus.DELIVERED }}
          statusMeta={STATUS_META[OrderStatus.DELIVERED]}
          currentStep={5}
          isDeliveryFailed={false}
          isTerminal
          etaMinsRemaining={null}
          restaurantPhone="+923001112233"
        />
      </MemoryRouter>,
    );
    expect(screen.getByText(/View receipt & rate order/i)).toBeTruthy();
  });
});
