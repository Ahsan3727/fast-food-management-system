import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { OrderStatus, PaymentMethod } from '@fastfood/shared-types';
import { Order, OrderDocument } from './order.schema';
import {
  CustomerReceivable,
  CustomerReceivableDocument,
  RiderDebit,
  RiderDebitDocument,
} from './receivables.schema';

@Injectable()
export class ReconciliationService {
  constructor(
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    @InjectModel(CustomerReceivable.name) private readonly receivableModel: Model<CustomerReceivableDocument>,
    @InjectModel(RiderDebit.name) private readonly debitModel: Model<RiderDebitDocument>,
  ) {}

  async getSummary(days = 7) {
    const safeDays = Math.min(Math.max(Math.floor(days) || 7, 1), 90);
    const since = new Date(Date.now() - safeDays * 86_400_000);

    const [deliveredOrders, openExceptions, openReceivables, openDebits, riders] = await Promise.all([
      this.orderModel
        .find({
          status: OrderStatus.DELIVERED,
          deliveredAt: { $gte: since },
          'payment.method': PaymentMethod.COD,
        })
        .select('orderNumber totalPaisa cashCollectedPaisa cashOverPaisa cashDiscrepancyPaisa deliveredAt riderId')
        .lean(),
      this.orderModel
        .find({ 'cashException.status': 'open' })
        .select('orderNumber totalPaisa cashException riderId status createdAt')
        .lean(),
      this.receivableModel.find({ status: 'open' }).sort({ createdAt: -1 }).lean(),
      this.debitModel.find({ status: 'open' }).sort({ createdAt: -1 }).lean(),
      this.orderModel.db?.collection('riders')?.find({}).toArray() ?? Promise.resolve([]),
    ]);

    const totalExpectedPaisa = deliveredOrders.reduce((s, o) => s + Number(o.totalPaisa ?? 0), 0);
    const totalCollectedPaisa = deliveredOrders.reduce(
      (s, o) => s + Number(o.cashCollectedPaisa ?? o.payment?.amountCollectedPaisa ?? o.totalPaisa ?? 0),
      0,
    );
    const totalUnsettledRiderCashPaisa = (riders as any[]).reduce(
      (s, r) => s + Number(r.unsettledCashPaisa ?? 0),
      0,
    );
    const totalReceivablesPaisa = openReceivables.reduce((s, r) => s + Number(r.amountPaisa ?? 0), 0);
    const totalRiderDebitsPaisa = openDebits.reduce((s, d) => s + Number(d.amountPaisa ?? 0), 0);

    return {
      rangeDays: safeDays,
      deliveredOrdersCount: deliveredOrders.length,
      totalExpectedPaisa,
      totalCollectedPaisa,
      cashCollectionDeltaPaisa: totalCollectedPaisa - totalExpectedPaisa,
      totalUnsettledRiderCashPaisa,
      openCashExceptionsCount: openExceptions.length,
      openExceptions,
      totalReceivablesPaisa,
      openReceivables,
      totalRiderDebitsPaisa,
      openDebits,
      hasDiscrepancy:
        openExceptions.length > 0 ||
        openReceivables.length > 0 ||
        openDebits.length > 0 ||
        totalCollectedPaisa < totalExpectedPaisa,
    };
  }
}
