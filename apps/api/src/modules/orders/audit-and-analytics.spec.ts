import { OrderStatus } from '@fastfood/shared-types';
import { AuditController, AuditService } from '../audit/audit.module';
import { OrderAnalyticsService, escapeCsvCell } from './order-analytics.service';

describe('AuditModule & OrderAnalyticsService (WP-12)', () => {
  it('escapeCsvCell neutralizes spreadsheet formula prefixes and escapes quotes', () => {
    expect(escapeCsvCell('=CMD()')).toBe("'=CMD()");
    expect(escapeCsvCell('+1-2')).toBe("'+1-2");
    expect(escapeCsvCell('hello, "world"')).toBe('"hello, ""world"""');
    expect(escapeCsvCell(null)).toBe('');
  });

  it('OrderAnalyticsService builds trend, hourly breakdown, ratings, and CSV export', async () => {
    const todayIso = new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10);
    const aggregate = jest
      .fn()
      .mockResolvedValueOnce([{ _id: todayIso, revenuePaisa: 120000, count: 2 }])
      .mockResolvedValueOnce([
        { _id: OrderStatus.DELIVERED, count: 2 },
        { _id: OrderStatus.PLACED, count: 1 },
      ])
      .mockResolvedValueOnce([{ _id: 19, orders: 3 }])
      .mockResolvedValueOnce([{ _id: 'm1', name: 'Zinger', qty: 4, revenuePaisa: 100000 }])
      .mockResolvedValueOnce([{ _id: null, avgFood: 4.5, avgRider: 4.8, count: 2 }]);

    const svc = new OrderAnalyticsService({ aggregate } as any);
    const res = await svc.getAnalytics(7);
    expect(res.rangeDays).toBe(7);
    expect(res.summary.totalRevenuePaisa).toBe(120000);
    expect(res.summary.deliveredCount).toBe(2);
    expect(res.summary.avgOrderValuePaisa).toBe(60000);
    expect(res.summary.avgFoodRating).toBe(4.5);
    expect(res.hourlyBreakdown.find((h) => h.hour === '19:00')?.orders).toBe(3);
    expect(res.topItems[0]?.name).toBe('Zinger');

    const emptyAgg = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new Error('no rating agg'));
    const csvSvc = new OrderAnalyticsService({ aggregate: emptyAgg } as any);
    const csv = await csvSvc.exportCsv(2);
    expect(csv).toContain('Date (Asia/Karachi)');
    expect(csv.split('\n')).toHaveLength(3);
  });

  it('AuditService records entries and filters/paginates audit list via AuditController', async () => {
    const save = jest.fn().mockResolvedValue({});
    const auditModel: any = jest.fn().mockImplementation((doc) => ({ ...doc, save }));
    const limit = jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([{ action: 'PRICE_FIX' }]) });
    const skip = jest.fn().mockReturnValue({ limit });
    const sort = jest.fn().mockReturnValue({ skip });
    auditModel.find = jest.fn().mockReturnValue({ sort });
    auditModel.countDocuments = jest.fn().mockResolvedValue(1);

    const svc = new AuditService(auditModel);
    await svc.record({ actorId: 'adm-1', action: 'PRICE_FIX', targetId: 'ord-1', reason: 'fix' });
    expect(save).toHaveBeenCalledTimes(1);

    const ctrl = new AuditController(svc);
    const filtered = await ctrl.list({ action: 'PRICE_FIX', targetId: 'ord-1', page: 2, limit: 25 });
    expect(filtered.page).toBe(2);
    expect(filtered.limit).toBe(25);
    expect(auditModel.find).toHaveBeenCalledWith({ action: 'PRICE_FIX', targetId: 'ord-1' });

    const unfiltered = await ctrl.list({});
    expect(unfiltered.page).toBe(1);
    expect(unfiltered.limit).toBe(50);
    expect(auditModel.find).toHaveBeenCalledWith({});
  });
});
