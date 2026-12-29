// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { PullToRefresh, RefreshButton } from '@fastfood/ui';
import { CustomerPageRefreshButton } from './useAppRefresh';
import TopNav from '@/components/TopNav';

vi.mock('@/hooks/useActiveOrders', () => ({
  useHasActiveOrders: () => false,
}));

describe('Universal Page Refresher (Customer & @fastfood/ui)', () => {
  beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('invalidates active queries, locks duplicate clicks, and shows Updated feedback on CustomerPageRefreshButton', async () => {
    const qc = new QueryClient();
    const invSpy = vi.spyOn(qc, 'invalidateQueries').mockResolvedValue(undefined);
    const extraSpy = vi.fn().mockResolvedValue(undefined);

    render(
      <QueryClientProvider client={qc}>
        <CustomerPageRefreshButton label="Refresh" extraRefresh={extraSpy} />
      </QueryClientProvider>,
    );

    const btn = screen.getByRole('button', { name: 'Refresh page' });
    fireEvent.click(btn);
    fireEvent.click(btn);

    expect(btn.getAttribute('aria-busy')).toBe('true');
    await waitFor(() => {
      expect(btn.getAttribute('aria-busy')).toBe('false');
    });
    expect(invSpy).toHaveBeenCalledTimes(1);
    expect(invSpy).toHaveBeenCalledWith({ refetchType: 'active' });
    expect(extraSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Updated')).toBeTruthy();
  });

  it('renders Refresh button inside Customer TopNav on desktop/laptop', () => {
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <TopNav active="home" />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByRole('button', { name: 'Refresh page' })).toBeTruthy();
  });

  it('PullToRefresh triggers on vertical top pull and ignores Leaflet/horizontal drags', () => {
    const onRefresh = vi.fn();
    const { container } = render(
      <PullToRefresh onRefresh={onRefresh}>
        <div data-testid="page-body">Body</div>
        <div className="leaflet-container" data-testid="map-box" />
      </PullToRefresh>,
    );
    const root = container.firstElementChild as HTMLElement;

    // Horizontal swipe -> ignored
    fireEvent.touchStart(screen.getByTestId('page-body'), { touches: [{ clientX: 100, clientY: 100 }] });
    fireEvent.touchMove(root, { touches: [{ clientX: 220, clientY: 110 }] });
    fireEvent.touchEnd(root);
    expect(onRefresh).not.toHaveBeenCalled();

    // Map drag -> ignored
    fireEvent.touchStart(screen.getByTestId('map-box'), { touches: [{ clientX: 100, clientY: 100 }] });
    fireEvent.touchMove(root, { touches: [{ clientX: 100, clientY: 260 }] });
    fireEvent.touchEnd(root);
    expect(onRefresh).not.toHaveBeenCalled();

    // Vertical top pull beyond threshold -> refreshes cleanly
    fireEvent.touchStart(screen.getByTestId('page-body'), { touches: [{ clientX: 100, clientY: 40 }] });
    fireEvent.touchMove(root, { touches: [{ clientX: 102, clientY: 200 }] });
    expect(screen.getByTestId('pull-refresh-pill').textContent).toContain('Release to refresh');
    act(() => {
      fireEvent.touchEnd(root);
    });
    expect(onRefresh).toHaveBeenCalledTimes(1);

    cleanup();
    render(<RefreshButton onRefresh={onRefresh} refreshing />);
    expect(screen.getByRole('button', { name: 'Refreshing…' }).hasAttribute('disabled')).toBe(true);
  });
});
