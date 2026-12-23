// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { OrderStatus } from '@fastfood/shared-types';
import { playOrderChime, unlockAudio, isAudioReady } from './lib/alerts';
import { printKotReceipt, tryPrintBridgeKot } from './lib/printKot';
import { OrderDrawerCustomerCard } from './components/order-drawer/OrderDrawerCustomerCard';
import { OrderDrawerItemsSection } from './components/order-drawer/OrderDrawerItemsSection';
import {
  OrderDrawerLocationSection,
  OrderDrawerTimelineSection,
} from './components/order-drawer/OrderDrawerLocationTimeline';
import { DashboardTableView } from './components/dashboard/DashboardTableView';
import { DashboardBoardView } from './components/dashboard/DashboardBoardView';
import { FleetMapPanel } from './components/riders/FleetMapPanel';

vi.mock('leaflet', () => ({
  default: { divIcon: vi.fn(() => ({})) },
}));
vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: any) => <div data-testid="fleet-map">{children}</div>,
  TileLayer: () => null,
  Marker: ({ children }: any) => <div>{children}</div>,
  Popup: ({ children }: any) => <div>{children}</div>,
}));

describe('Admin Kitchen, OrderDrawer, KOT Print & Audio Alerts (WP-12)', () => {
  afterEach(() => {
    cleanup();
  });
  const sampleOrder = {
    _id: 'ord-1',
    orderNumber: 'FD-200',
    status: OrderStatus.PLACED,
    customerName: 'Hamza',
    customerPhone: '+923001234567',
    totalPaisa: 125000,
    subtotalPaisa: 115000,
    deliveryFeePaisa: 10000,
    discountPaisa: 5000,
    promoCode: 'FAST50',
    notes: 'Extra spicy',
    createdAt: new Date(Date.now() - 12 * 60_000).toISOString(),
    items: [
      {
        quantity: 2,
        name: 'Zinger Burger',
        sizeLabel: 'Large',
        addOns: ['Extra Cheese'],
        unitPricePaisa: 57500,
        lineTotalPaisa: 115000,
      },
    ],
    deliveryAddress: {
      addressLine: 'Main Boulevard, Chiniot',
      landmark: 'Near Clock Tower',
    },
    cashException: {
      status: 'open',
      offeredPaisa: 100000,
      expectedPaisa: 125000,
      reason: 'Customer paid Rs. 1,000 note only',
    },
    statusHistory: [{ status: OrderStatus.PLACED, at: new Date().toISOString(), note: 'Placed' }],
  };

  it('prints escaped KOT receipt and handles web audio alerts safely', async () => {
    const write = vi.fn();
    const open = vi.fn();
    const close = vi.fn();
    const openSpy = vi.spyOn(window, 'open').mockReturnValue({
      document: { open, write, close },
    } as any);

    printKotReceipt({ ...sampleOrder, customerName: '<script>x</script>' }, 'FastFood');
    expect(openSpy).toHaveBeenCalled();
    expect(write).toHaveBeenCalled();
    const html = String(write.mock.calls[0][0]);
    expect(html).toContain('&lt;script&gt;x&lt;/script&gt;');
    expect(html).toContain('KITCHEN ORDER #FD-200');

    expect(isAudioReady()).toBe(false);
    await expect(unlockAudio()).resolves.toBeTypeOf('boolean');
    playOrderChime();
    openSpy.mockRestore();
  });

  it('renders OrderDrawerCustomerCard with cash exception actions and delegates resolution', () => {
    const onResolve = vi.fn();
    render(
      <OrderDrawerCustomerCard
        order={sampleOrder}
        isAdmin
        exceptionNote=""
        onChangeExceptionNote={vi.fn()}
        loading={false}
        onResolveCashException={onResolve}
      />,
    );

    expect(screen.getByText('Hamza')).toBeTruthy();
    expect(screen.getByText(/Open Cash Exception/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Charge Rider/i }));
    expect(onResolve).toHaveBeenCalledWith('charge_rider');
  });

  it('renders OrderDrawerItemsSection, LocationSection, and TimelineSection cleanly', () => {
    render(
      <>
        <OrderDrawerItemsSection
          order={sampleOrder}
          items={sampleOrder.items}
          subtotalPaisa={115000}
          deliveryFeePaisa={10000}
          totalPaisa={125000}
        />
        <OrderDrawerLocationSection
          addressText="Main Boulevard, Chiniot"
          landmarkText="Near Clock Tower"
          mapQuery="31.72,72.9789"
        />
        <OrderDrawerTimelineSection statusHistory={sampleOrder.statusHistory} />
      </>,
    );

    expect(screen.getByText(/Ordered Items \(1\)/i)).toBeTruthy();
    expect(screen.getByText(/Zinger Burger/i)).toBeTruthy();
    expect(screen.getByText(/Main Boulevard, Chiniot/i)).toBeTruthy();
    expect(screen.getByText(/Status Timeline/i)).toBeTruthy();
  });

  it('renders DashboardTableView and DashboardBoardView with kanban stage actions', async () => {
    const onAction = vi.fn();
    const onSelectOrder = vi.fn();

    render(
      <>
        <DashboardTableView
          orders={[sampleOrder]}
          onSelectOrder={onSelectOrder}
          onAction={onAction}
          loading={false}
        />
        <DashboardBoardView
          mobileTab="new"
          onSelectMobileTab={vi.fn()}
          placedOrders={[sampleOrder]}
          kitchenOrders={[]}
          readyOrders={[]}
          transitOrders={[]}
          exceptionOrders={[sampleOrder]}
          onSelectOrder={onSelectOrder}
          onAction={onAction}
          loading={false}
        />
      </>,
    );

    const acceptButtons = screen.getAllByRole('button', { name: /Accept/i });
    fireEvent.click(acceptButtons[0]);
    expect(onAction).toHaveBeenCalledWith('ord-1', OrderStatus.ACCEPTED);
    await expect(tryPrintBridgeKot(sampleOrder, 'kot')).resolves.toEqual({
      printedViaAgent: false,
      printerHealthy: false,
    });
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ printed: true, printerHealthy: true }),
      } as any);
    await expect(tryPrintBridgeKot(sampleOrder, 'kot', 'http://127.0.0.1:9109')).resolves.toEqual({
      printedViaAgent: true,
      printerHealthy: true,
      error: undefined,
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      'http://127.0.0.1:9109/print',
      expect.objectContaining({ method: 'POST' }),
    );
    fetchSpy.mockRestore();

    // When thermal bridge succeeds, browser print popup should NOT also open; when it fails, browser fallback opens
    const okBridgeFetch = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ printed: true, printerHealthy: true }),
    } as any);
    const popupGuardSpy = vi.spyOn(window, 'open').mockReturnValue({
      document: { open: vi.fn(), write: vi.fn(), close: vi.fn() },
    } as any);
    printKotReceipt(sampleOrder, 'FastFood', 'http://127.0.0.1:9109');
    await Promise.resolve();
    await Promise.resolve();
    expect(popupGuardSpy).not.toHaveBeenCalled();
    okBridgeFetch.mockRestore();

    const failBridgeFetch = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('ECONNREFUSED'));
    printKotReceipt(sampleOrder, 'FastFood', 'http://127.0.0.1:9109');
    await new Promise((r) => setTimeout(r, 0));
    expect(popupGuardSpy).toHaveBeenCalledTimes(1);
    failBridgeFetch.mockRestore();
    popupGuardSpy.mockRestore();

    render(
      <MemoryRouter>
        <FleetMapPanel
          appConfig={{ restaurantLat: 31.72, restaurantLng: 72.9789 }}
          riderLocations={[]}
          liveCoords={{}}
          capacityReport={{
            onlineRiders: 3,
            activeShiftRiders: 2,
            activeDeliveriesCount: 1,
            estimatedHourlyCapacity: 9,
            recommendedFleetSizeForTarget: 2,
            utilizationPercent: 50,
            estimatedFleetEtaMinutes: 22,
          }}
          onRefresh={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText('22 min')).toBeTruthy();
    expect(screen.getByText('9 ord/hr')).toBeTruthy();
    expect(screen.getByText('50% (2 on shift)')).toBeTruthy();
  });
});
