import { estimateFleetEtaMinutes, rankDispatchCandidates, scoreCandidateRider } from './smart-dispatch.helper';
import { RiderShiftService } from '../riders/rider-shift.service';

describe('WP-22 Smart Dispatch & Rider Shifts', () => {
  it('scores closer, idle, on-shift, fair riders ahead of busy or over-offered riders', () => {
    const now = Date.now();
    const candidates = [
      {
        userId: 'busy-far',
        lat: 31.78,
        lng: 73.03,
        activeOrderCount: 2,
        offersToday: 12,
        lastOfferAt: now - 60_000,
        onShift: true,
      },
      {
        userId: 'near-idle',
        lat: 31.721,
        lng: 72.979,
        activeOrderCount: 0,
        offersToday: 1,
        lastOfferAt: now - 15 * 60_000,
        onShift: true,
      },
      {
        userId: 'blind-offshift',
        activeOrderCount: 0,
        offersToday: 0,
        onShift: false,
      },
    ];

    const ranked = rankDispatchCandidates(candidates, { lat: 31.72, lng: 72.9789 }, { nowMs: now });
    expect(ranked[0].userId).toBe('near-idle');
    expect(ranked[ranked.length - 1].userId).toBe('busy-far');
    expect(scoreCandidateRider(candidates[1], { lat: 31.72, lng: 72.9789 }, now).distanceKm).toBeLessThan(1);

    const flatRollback = rankDispatchCandidates(
      candidates,
      { lat: 31.72, lng: 72.9789 },
      { smartDispatchEnabled: false },
    );
    expect(flatRollback.map((c) => c.userId)).toEqual(['busy-far', 'near-idle', 'blind-offshift']);
  });

  it('simulates 20 riders x 100 orders cleanly without rider starvation', () => {
    const now = Date.now();
    const counts = new Map<string, number>();
    const fleet = Array.from({ length: 20 }, (_, i) => ({
      userId: `r-${i}`,
      lat: 31.72 + (i % 5) * 0.005,
      lng: 72.9789 + (i % 4) * 0.005,
      activeOrderCount: 0,
      offersToday: 0,
      lastOfferAt: null as number | null,
      onShift: true,
    }));

    for (let o = 0; o < 100; o += 1) {
      const top = rankDispatchCandidates(fleet, { lat: 31.72, lng: 72.9789 }, { nowMs: now + o * 1000 })[0];
      counts.set(top.userId, (counts.get(top.userId) ?? 0) + 1);
      const target = fleet.find((r) => r.userId === top.userId)!;
      target.offersToday += 1;
      target.lastOfferAt = now + o * 1000;
    }

    expect(counts.size).toBe(20);
    expect(estimateFleetEtaMinutes(10, 15, 15)).toBeGreaterThanOrEqual(25);
    expect(
      scoreCandidateRider(
        { userId: 'date-rider', lastOfferAt: new Date(now - 120_000) },
        { lat: 31.72, lng: 72.9789 },
        now,
      ).distanceKm,
    ).toBeNull();
    expect(
      scoreCandidateRider(
        { userId: 'iso-rider', lastOfferAt: new Date(now - 60_000).toISOString() },
        { lat: 31.72, lng: 72.9789 },
        now,
      ).score,
    ).toBeGreaterThan(0);
  });

  it('RiderShiftService tracks shift start/end history and capacity report', async () => {
    const shiftStart = new Date(Date.now() - 3_600_000);
    const riderModel: any = {
      findOneAndUpdate: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ userId: 'r1', isOnline: true, currentShiftStart: shiftStart }),
      }),
      findOne: jest.fn().mockImplementation(() => {
        const doc = { userId: 'r1', currentShiftStart: shiftStart, offersToday: 0, shiftHistory: [] };
        return {
          lean: jest.fn().mockResolvedValue(doc),
          select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(doc) }),
        };
      }),
      updateMany: jest.fn().mockResolvedValue({}),
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([
            { userId: 'r1', currentShiftStart: shiftStart },
            { userId: 'r2', currentShiftStart: shiftStart },
          ]),
        }),
      }),
    };
    const connection: any = {
      collection: jest.fn().mockReturnValue({ countDocuments: jest.fn().mockResolvedValue(4) }),
    };

    const svc = new RiderShiftService(riderModel, connection);
    const started = await svc.startShift('r1');
    expect(started?.isOnline).toBe(true);
    await svc.endShift('r1');
    expect(riderModel.findOneAndUpdate).toHaveBeenCalledWith(
      { userId: 'r1' },
      expect.objectContaining({ $push: expect.any(Object) }),
      { new: true },
    );
    await svc.recordOfferDispatched(['r1', 'r2']);

    const report = await svc.getCapacityReport(15);
    expect(report.onlineRiders).toBe(2);
    expect(report.activeDeliveriesCount).toBe(4);
    expect(report.recommendedFleetSizeForTarget).toBe(125);
    expect(report.estimatedFleetEtaMinutes).toBeGreaterThanOrEqual(25);

    const hist = await svc.getShiftHistory('r1');
    expect(hist.offersToday).toBe(0);
    await svc.recordOfferDispatched([]);

    riderModel.find.mockReturnValue({
      select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }),
    });
    const emptySvc = new RiderShiftService(riderModel);
    const emptyReport = await emptySvc.getCapacityReport();
    expect(emptyReport.utilizationPercent).toBe(0);
  });
});
