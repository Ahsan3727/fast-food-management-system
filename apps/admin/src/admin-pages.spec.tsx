// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DiscountType } from '@fastfood/shared-types';
import { BlockedPhonesTab } from './components/BlockedPhonesTab';
import { PromoCodesSection } from './components/PromoCodesSection';
import { ErrorState } from './components/ui/ErrorState';
import { EmptyState } from './components/ui/EmptyState';
import { PageHeader } from './components/ui/PageHeader';
import api from './lib/api';

vi.mock('./lib/api', () => ({
  default: {
    post: vi.fn().mockResolvedValue({ data: {} }),
    patch: vi.fn().mockResolvedValue({ data: {} }),
    delete: vi.fn().mockResolvedValue({ data: {} }),
  },
}));

vi.mock('react-hot-toast', () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));

describe('Admin Management Tabs & Shared UI Components (WP-12)', () => {
  beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders BlockedPhonesTab and submits phone blocks cleanly', async () => {
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <BlockedPhonesTab
          isAdmin
          blockedPhones={[{ _id: 'bp1', phone: '+923001112233', reason: 'Prank', createdAt: new Date().toISOString() }]}
        />
      </QueryClientProvider>,
    );

    expect(screen.getByText('+923001112233')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText(/Phone/i), { target: { value: '03009998877' } });
    fireEvent.submit(screen.getByPlaceholderText(/Phone/i).closest('form')!);
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        '/users/blocked-phones',
        expect.objectContaining({ phone: '03009998877' }),
      ),
    );
  });

  it('renders PromoCodesSection and creates/toggles promos', async () => {
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <PromoCodesSection
          isAdmin
          promos={[
            {
              _id: 'pr1',
              code: 'EID20',
              description: 'Eid deal',
              discountType: DiscountType.PERCENT,
              discountValue: 20,
              minOrderPaisa: 50000,
              maxDiscountPaisa: 30000,
              usedCount: 3,
              usageLimit: 50,
              isActive: true,
            },
          ]}
        />
      </QueryClientProvider>,
    );

    expect(screen.getByText('EID20')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Disable' }));
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith('/promos/pr1', { isActive: false }),
    );
  });

  it('renders PageHeader, ErrorState with retry, and EmptyState cleanly', () => {
    const onRetry = vi.fn();
    render(
      <>
        <PageHeader title="Orders Queue" subtitle="Live monitoring" updatedAt="just now" />
        <ErrorState title="Load failed" message="Offline" onRetry={onRetry} />
        <EmptyState title="No orders" description="Waiting for orders" />
      </>,
    );

    expect(screen.getByText('Orders Queue')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Try Again/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByText('No orders')).toBeTruthy();
  });
});
