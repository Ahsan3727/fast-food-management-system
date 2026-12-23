import { Injectable, Optional } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model } from 'mongoose';
import { OrderStatus } from '@fastfood/shared-types';
import { Rider, RiderDocument } from './rider.schema';
import { estimateFleetEtaMinutes } from '../orders/smart-dispatch.helper';

export interface FleetCapacityReport {
  onlineRiders: number;
  activeShiftRiders: number;
  activeDeliveriesCount: number;
  roundTripMinutes: number;
  ordersPerRiderPerHour: number;
  estimatedHourlyCapacity: number;
  targetOrdersPerHour: number;
  recommendedFleetSizeForTarget: number;
  utilizationPercent: number;
  estimatedFleetEtaMinutes: number;
}

@Injectable()
export class RiderShiftService {
  constructor(
    @InjectModel(Rider.name) private readonly riderModel: Model<RiderDocument>,
    @Optional() @InjectConnection() private readonly connection?: Connection,
  ) {}

  async startShift(userId: string): Promise<Record<string, any> | null> {
    const now = new Date();
    return this.riderModel
      .findOneAndUpdate(
        { userId },
        {
          $setOnInsert: { userId },
          $set: { isOnline: true, currentShiftStart: now },
        },
        { upsert: true, new: true },
      )
      .lean();
  }

  async endShift(userId: string): Promise<Record<string, any> | null> {
    const existing = await this.riderModel.findOne({ userId }).lean();
    const now = new Date();
    const shiftStart = existing?.currentShiftStart;
    const deliveriesInShift = 0;

    const update: Record<string, unknown> = {
      $set: { isOnline: false, currentShiftStart: null },
    };
    if (shiftStart) {
      update.$push = {
        shiftHistory: {
          $each: [{ startedAt: shiftStart, endedAt: now, deliveries: deliveriesInShift }],
          $slice: -30,
        },
      };
    }
    return this.riderModel.findOneAndUpdate({ userId }, update, { new: true }).lean();
  }

  async recordOfferDispatched(userIds: string[]): Promise<void> {
    if (!userIds || userIds.length === 0) return;
    const now = new Date();
    await this.riderModel
      .updateMany(
        { userId: { $in: userIds } },
        { $inc: { offersToday: 1 }, $set: { lastOfferAt: now } },
      )
      .catch(() => {});
  }

  async getShiftHistory(userId: string) {
    const rider = await this.riderModel
      .findOne({ userId })
      .select('currentShiftStart offersToday lastOfferAt shiftHistory')
      .lean();
    return {
      currentShiftStart: rider?.currentShiftStart ?? null,
      offersToday: rider?.offersToday ?? 0,
      lastOfferAt: rider?.lastOfferAt ?? null,
      shiftHistory: [...(rider?.shiftHistory ?? [])].reverse(),
    };
  }

  async getCapacityReport(basePrepMinutes = 15): Promise<FleetCapacityReport> {
    const riders = await this.riderModel
      .find({ isOnline: true })
      .select('userId currentShiftStart')
      .lean();
    const onlineRiders = riders.length;
    const activeShiftRiders = riders.filter((r) => Boolean(r.currentShiftStart)).length;

    let activeDeliveriesCount = 0;
    try {
      const ordersColl = this.connection?.collection?.('orders');
      if (ordersColl) {
        activeDeliveriesCount = await ordersColl.countDocuments({
          status: {
            $in: [OrderStatus.READY, OrderStatus.RIDER_ASSIGNED, OrderStatus.PICKED_UP],
          },
        });
      }
    } catch {
      activeDeliveriesCount = 0;
    }

    const roundTripMinutes = 15;
    const ordersPerRiderPerHour = Math.floor(60 / roundTripMinutes);
    const estimatedHourlyCapacity = onlineRiders * ordersPerRiderPerHour;
    const targetOrdersPerHour = 500;
    const recommendedFleetSizeForTarget = Math.ceil(targetOrdersPerHour / ordersPerRiderPerHour);
    const utilizationPercent =
      onlineRiders === 0
        ? activeDeliveriesCount > 0
          ? 100
          : 0
        : Math.min(100, Math.round((activeDeliveriesCount / Math.max(1, onlineRiders)) * 100));

    return {
      onlineRiders,
      activeShiftRiders,
      activeDeliveriesCount,
      roundTripMinutes,
      ordersPerRiderPerHour,
      estimatedHourlyCapacity,
      targetOrdersPerHour,
      recommendedFleetSizeForTarget,
      utilizationPercent,
      estimatedFleetEtaMinutes: estimateFleetEtaMinutes(
        onlineRiders,
        activeDeliveriesCount,
        basePrepMinutes,
      ),
    };
  }
}
