// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { OrderStatus } from '@fastfood/shared-types';
import { OrderDrawerActions } from './OrderDrawerActions';

describe('OrderDrawerActions Stage Transitions', () => {
  const baseProps = {
    userRole: 'admin',
    isAdmin: true,
    canManageReady: true,
    loading: false,
    activeRiders: [{ _id: 'r1', name: 'Ali Rider', isOnline: true }],
    selectedRiderId: '',
    onSelectRider: vi.fn(),
    onAssignRider: vi.fn(),
    onUnassignRider: vi.fn(),
    onTransitionStatus: vi.fn(),
    onRequestReason: vi.fn(),
    showOverride: false,
    onSetShowOverride: vi.fn(),
    overrideCash: '500',
    onChangeOverrideCash: vi.fn(),
    overrideNote: '',
    onChangeOverrideNote: vi.fn(),
    onAdminOverrideDeliver: vi.fn(),
  };

  it('renders appropriate controls for PLACED, READY, DELIVERY_FAILED, and PICKED_UP', () => {
    const { rerender } = render(
      <OrderDrawerActions {...baseProps} order={{ status: OrderStatus.PLACED }} />,
    );
    expect(screen.getByText('Accept Order')).toBeTruthy();

    rerender(<OrderDrawerActions {...baseProps} order={{ status: OrderStatus.READY }} />);
    expect(screen.getByLabelText('Select rider to assign')).toBeTruthy();

    rerender(
      <OrderDrawerActions {...baseProps} order={{ status: OrderStatus.DELIVERY_FAILED }} />,
    );
    expect(screen.getByText('Retry Dispatch (Ready)')).toBeTruthy();

    rerender(<OrderDrawerActions {...baseProps} order={{ status: OrderStatus.PICKED_UP }} />);
    expect(screen.getByText(/Force Mark Delivered/i)).toBeTruthy();
  });
});
