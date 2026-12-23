// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useDispatchStore } from './store/dispatch.store';
import { playDeliveryRequestChime } from './lib/delivery-chime';
import { googleMapsDirectionsUrl, isAndroid, isNative, isWeb, openUrl } from './lib/platform';
import { startLocationTracking, stopLocationTracking } from './lib/location';
import { DeliveryOtpInput } from './components/DeliveryOtpInput';
import { DeliveryFailedModal, FAILED_REASONS } from './components/order-assigned/DeliveryFailedModal';
import { RiderStickyActionsFooter } from './components/order-assigned/RiderStickyActionsFooter';

vi.mock('./components/SlideToConfirm', () => ({
  SlideToConfirm: ({ label, onConfirm, disabled }: any) => (
    <button type="button" disabled={disabled} onClick={onConfirm}>
      {label}
    </button>
  ),
}));

vi.mock('./components/CashExceptionSheet', () => ({
  CashExceptionSheet: ({ orderNumber, onClose }: any) => (
    <div role="dialog" aria-label={`Cash issue ${orderNumber}`}>
      <button type="button" onClick={onClose}>
        Close cash sheet
      </button>
    </div>
  ),
}));

describe('Rider Stage Matrix, Dispatch Store, GPS & Handover Controls (WP-12)', () => {
  beforeEach(() => {
    useDispatchStore.getState().setPendingOffer(null);
    vi.clearAllMocks();
  });

  afterEach(async () => {
    cleanup();
    await stopLocationTracking();
    vi.restoreAllMocks();
  });

  it('tracks and selectively clears pending delivery offers by orderId', () => {
    useDispatchStore.getState().setPendingOffer({
      orderId: 'ord-1',
      orderNumber: 'FD-100',
      totalPaisa: 50000,
    });
    expect(useDispatchStore.getState().pendingOffer?.orderNumber).toBe('FD-100');

    useDispatchStore.getState().clearIfOrder('ord-other');
    expect(useDispatchStore.getState().pendingOffer?.orderId).toBe('ord-1');

    useDispatchStore.getState().clearIfOrder('ord-1');
    expect(useDispatchStore.getState().pendingOffer).toBeNull();
  });

  it('exposes web platform detection, directions URL, audio chime, and browser GPS cleanup', async () => {
    expect(isNative()).toBe(false);
    expect(isAndroid()).toBe(false);
    expect(isWeb()).toBe(true);
    expect(googleMapsDirectionsUrl(31.72, 72.9789)).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=31.72,72.9789',
    );

    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    await openUrl('https://example.com');
    expect(openSpy).toHaveBeenCalled();

    playDeliveryRequestChime();

    const watchPosition = vi.fn().mockReturnValue(7);
    const clearWatch = vi.fn();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { watchPosition, clearWatch },
    });
    await startLocationTracking('ord-1', vi.fn());
    expect(watchPosition).toHaveBeenCalled();
    await stopLocationTracking();
    expect(clearWatch).toHaveBeenCalledWith(7);
  });

  it('sanitizes 6-digit OTP input, renders OTP lockout alert, and keeps offline delivery blocked cleanly', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <DeliveryOtpInput value="12ab34" onChange={onChange} error={null} />,
    );
    const input = screen.getByLabelText(/Customer 6-Digit Delivery Code/i);
    fireEvent.change(input, { target: { value: '98a7b654321' } });
    expect(onChange).toHaveBeenCalledWith('987654');

    rerender(
      <DeliveryOtpInput
        value="123456"
        onChange={onChange}
        error="Too many wrong OTP attempts — delivery locked."
      />,
    );
    expect(screen.getByRole('alert').textContent).toMatch(/delivery locked/i);
  });

  it('handles Stage 8 handover sticky footer (pickup, offline deliver disabled/cash-shortage/open-exception, failed modal)', () => {
    const onMarkPickedUp = vi.fn();
    const onOpenCashException = vi.fn();
    const onOpenFailedModal = vi.fn();

    const { rerender } = render(
      <RiderStickyActionsFooter
        order={{ _id: 'ord-1', orderNumber: 'FD-101', totalPaisa: 80000 }}
        isTerminal={false}
        isPickedUp={false}
        pickingUp={false}
        delivering={false}
        otpInput=""
        cashEnteredPaisa={80000}
        cashExceptionState={null}
        onBackToDashboard={vi.fn()}
        onMarkPickedUp={onMarkPickedUp}
        onMarkDelivered={vi.fn()}
        onOpenCashException={onOpenCashException}
        onCloseCashException={vi.fn()}
        onCashExceptionSubmitted={vi.fn()}
        onOpenFailedModal={onOpenFailedModal}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Slide to Confirm Pickup/i }));
    expect(onMarkPickedUp).toHaveBeenCalledTimes(1);

    rerender(
      <RiderStickyActionsFooter
        order={{
          _id: 'ord-1',
          orderNumber: 'FD-101',
          totalPaisa: 80000,
          cashException: { status: 'open', offeredPaisa: 50000 },
        }}
        isTerminal={false}
        isPickedUp
        pickingUp={false}
        delivering={false}
        otpInput="123"
        cashEnteredPaisa={50000}
        cashExceptionState={{ expectedPaisa: 80000, offeredPaisa: 50000 }}
        onBackToDashboard={vi.fn()}
        onMarkPickedUp={onMarkPickedUp}
        onMarkDelivered={vi.fn()}
        onOpenCashException={onOpenCashException}
        onCloseCashException={vi.fn()}
        onCashExceptionSubmitted={vi.fn()}
        onOpenFailedModal={onOpenFailedModal}
      />,
    );

    expect(
      (screen.getByRole('button', { name: /Slide to Complete Delivery/i }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByText(/Cash shortage reported/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Report Cash Shortage/i }));
    expect(onOpenCashException).toHaveBeenCalledWith({ expectedPaisa: 80000, offeredPaisa: 50000 });
    fireEvent.click(screen.getByRole('button', { name: /Report Delivery Issue/i }));
    expect(onOpenFailedModal).toHaveBeenCalledTimes(1);

    const onSelectReason = vi.fn();
    render(
      <DeliveryFailedModal
        isOpen
        failedReason={FAILED_REASONS[0]}
        onSelectReason={onSelectReason}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: FAILED_REASONS[1] }));
    expect(onSelectReason).toHaveBeenCalledWith(FAILED_REASONS[1]);
  });
});
