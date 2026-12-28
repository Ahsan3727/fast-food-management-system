import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { OrderStatus } from '@fastfood/shared-types';
import {
  RESTAURANT_LAT,
  RESTAURANT_LNG,
  calculateHaversineDistanceKm,
  clampDeliveryRadiusKm,
  estimateDeliveryEtaMinutes,
} from '@fastfood/utils';
import { Order, OrderDocument } from './order.schema';
import { MenuService } from '../menu/menu.service';
import { UsersService } from '../users/users.service';
import { PromosService } from '../promos/promos.module';
import { AppConfigService } from '../app-config/app-config.module';
import { envInt } from '../../common/env';

export interface QuoteInput {
  items: { menuItemId: string; quantity: number; sizeLabel?: string; addOns?: string[] }[];
  deliveryAddress: { lat: number; lng: number; addressLine?: string; landmark?: string };
  promoCode?: string;
  redeemPoints?: number;
  userId?: string;
  promoIdentityKey?: string;
  isVerified?: boolean;
}

@Injectable()
export class OrderQuoteService {
  constructor(
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    private readonly menuService: MenuService,
    private readonly usersService: UsersService,
    @Optional() private readonly promosService?: PromosService,
    @Optional() private readonly appConfig?: AppConfigService,
  ) {}

  async computeQuote(input: QuoteInput) {
    const storeCfg = this.appConfig ? await this.appConfig.assertStoreAcceptingOrders() : null;
    const maxRadiusKm = clampDeliveryRadiusKm(storeCfg?.maxDeliveryRadiusKm);
    const originLat = storeCfg?.restaurantLat ?? RESTAURANT_LAT;
    const originLng = storeCfg?.restaurantLng ?? RESTAURANT_LNG;
    const distanceKm = calculateHaversineDistanceKm(
      originLat,
      originLng,
      input.deliveryAddress.lat,
      input.deliveryAddress.lng,
    );

    if (distanceKm > maxRadiusKm) {
      throw new BadRequestException(
        `Delivery address is outside our delivery area (${Math.round(distanceKm)} km away, maximum is ${maxRadiusKm} km)`,
      );
    }

    const priced = await this.menuService.validateCartAndPrice(input.items);
    const { itemSnapshots, totalPaisa: subtotalPaisa } = priced;
    const maxPrepMinutes = (priced as any).maxPrepMinutes ?? storeCfg?.basePrepMinutes ?? 15;

    const minOrderPaisa = storeCfg?.minOrderPaisa ?? 0;
    if (minOrderPaisa > 0 && subtotalPaisa < minOrderPaisa) {
      throw new BadRequestException(`Minimum order is Rs. ${Math.round(minOrderPaisa / 100)}`);
    }

    let appliedPromoCode: string | undefined;
    let discountPaisa = 0;
    if (input.promoCode?.trim() && this.promosService) {
      const promoKey = input.promoIdentityKey || (input.userId ? `u:${input.userId}` : 'anonymous');
      const promoRes = await this.promosService.validateAndCompute(
        input.promoCode,
        subtotalPaisa,
        promoKey,
      );
      appliedPromoCode = promoRes.code;
      discountPaisa = promoRes.discountPaisa;
    }

    let loyaltyPointsUsed = 0;
    let loyaltyDiscountPaisa = 0;
    const reqPoints = Math.max(0, Math.floor(input.redeemPoints ?? 0));
    if (reqPoints > 0 && (storeCfg?.loyaltyEnabled ?? true)) {
      if (input.isVerified === false) {
        throw new BadRequestException('Please verify your phone number to redeem loyalty points');
      }
      const user = input.userId ? await this.usersService.findById(input.userId) : null;
      const pointValuePaisa = storeCfg?.loyaltyPointValuePaisa ?? 100;
      const availablePoints = Number(user?.loyaltyPointsBalance ?? 0);
      if (reqPoints > availablePoints) {
        throw new BadRequestException(`You only have ${availablePoints} loyalty points available`);
      }
      const remainingAfterPromo = Math.max(0, subtotalPaisa - discountPaisa);
      const maxUsablePoints = Math.floor(remainingAfterPromo / pointValuePaisa);
      loyaltyPointsUsed = Math.min(reqPoints, maxUsablePoints);
      loyaltyDiscountPaisa = loyaltyPointsUsed * pointValuePaisa;
    }

    const freeThreshold = storeCfg?.freeDeliveryOverPaisa ?? envInt(process.env.FREE_DELIVERY_OVER_PAISA, 100000);
    const standardFee = storeCfg?.deliveryFeePaisa ?? envInt(process.env.DELIVERY_FEE_PAISA, 10000);
    const deliveryFeePaisa = subtotalPaisa >= freeThreshold ? 0 : standardFee;
    const totalPaisa = Math.max(0, subtotalPaisa - discountPaisa - loyaltyDiscountPaisa) + deliveryFeePaisa;

    let activeKitchenOrders = 0;
    if (typeof this.orderModel.countDocuments === 'function' && storeCfg) {
      activeKitchenOrders = await this.orderModel.countDocuments({
        status: { $in: [OrderStatus.PLACED, OrderStatus.ACCEPTED, OrderStatus.PREPARING] },
      });
    }
    const eta = estimateDeliveryEtaMinutes({
      distanceKm,
      activeKitchenOrders,
      basePrepMinutes: Math.max(maxPrepMinutes, storeCfg?.basePrepMinutes ?? 15),
      busyMode: storeCfg?.busyMode ?? false,
      busyExtraMinutes: storeCfg?.busyExtraMinutes ?? 15,
    });

    const earnRate = (storeCfg?.loyaltyEnabled ?? true) ? (storeCfg?.loyaltyEarnRatePercent ?? 5) : 0;
    const pointValue = storeCfg?.loyaltyPointValuePaisa ?? 100;
    const potentialEarnPoints =
      earnRate > 0 ? Math.floor(((subtotalPaisa - discountPaisa) * earnRate) / 100 / pointValue) : 0;

    return {
      itemSnapshots,
      subtotalPaisa,
      deliveryFeePaisa,
      promoCode: appliedPromoCode,
      discountPaisa,
      loyaltyPointsUsed,
      loyaltyDiscountPaisa,
      loyaltyPointsEarned: Math.max(0, potentialEarnPoints),
      totalPaisa,
      distanceKm: Math.round(distanceKm * 100) / 100,
      etaMinutes: eta.totalMinutes,
      estimatedPrepMinutes: eta.prepMinutes,
      estimatedDeliveryAt: new Date(Date.now() + eta.totalMinutes * 60_000),
      storeCfg,
    };
  }
}
