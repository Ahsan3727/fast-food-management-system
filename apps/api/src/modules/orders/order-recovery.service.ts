import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  isValidCanonicalPakistaniPhone,
  normalizePakistaniPhone,
  phoneLookupCandidates,
} from '@fastfood/utils';
import { Order, OrderDocument } from './order.schema';
import { AuthService } from '../auth/auth.service';
import { AuditService } from '../audit/audit.module';
import { AbuseService } from '../../common/abuse/abuse.module';
import type { AuthenticatedUser } from '../auth/types/authenticated-user';

@Injectable()
export class OrderRecoveryService {
  constructor(
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    @Optional() private readonly authService?: AuthService,
    @Optional() private readonly abuse?: AbuseService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async requestRecovery(phone: string, orderNumber: string, ip?: string) {
    const cleanPhone = normalizePakistaniPhone(phone);
    if (!cleanPhone || !isValidCanonicalPakistaniPhone(cleanPhone)) {
      throw new BadRequestException('A valid 11-digit Pakistani mobile number is required');
    }

    const cleanNumber = orderNumber.trim().toUpperCase();
    if (!cleanNumber) {
      throw new BadRequestException('Order number is required');
    }

    // Apply rate limits before checking DB so brute-forcing order numbers is throttled
    await this.abuse?.checkOtpRequestLimits(cleanPhone, ip);

    const candidates = phoneLookupCandidates(cleanPhone);
    const matched = await this.orderModel
      .findOne({
        orderNumber: cleanNumber,
        contactPhone: { $in: candidates },
      })
      .select('_id orderNumber')
      .lean();

    if (matched && this.authService) {
      await this.authService.requestOtp(cleanPhone, ip);
    }

    // Always return enumeration-safe generic message when order/phone doesn't match
    return {
      ok: true,
      message: 'If an order matches these details, a verification code has been sent.',
    };
  }

  async verifyRecovery(
    phone: string,
    orderNumber: string,
    code: string,
    opts: { sessionId?: string; deviceId?: string; platform?: string } = {},
  ) {
    if (!this.authService) {
      throw new BadRequestException('Recovery verification service unavailable');
    }
    const cleanPhone = normalizePakistaniPhone(phone);
    const cleanNumber = orderNumber.trim().toUpperCase();
    if (!cleanPhone || !isValidCanonicalPakistaniPhone(cleanPhone) || !cleanNumber) {
      throw new BadRequestException('Valid phone number and order number are required');
    }

    const authResult = await this.authService.verifyOtp(cleanPhone, code, undefined, opts);
    const userId = authResult.user._id;
    const candidates = phoneLookupCandidates(cleanPhone);

    const order = await this.orderModel
      .findOneAndUpdate(
        {
          orderNumber: cleanNumber,
          $or: [
            { customerId: userId },
            { contactPhone: { $in: candidates }, $or: [{ customerId: null }, { customerId: { $exists: false } }] },
          ],
        },
        {
          $set: {
            customerId: userId,
            claimedByUserId: userId,
            claimedAt: new Date(),
            ...(opts.sessionId ? { claimedBySessionId: opts.sessionId } : {}),
          },
        },
        { new: true },
      )
      .lean();

    if (!order) {
      throw new NotFoundException('Order not found for this phone number');
    }

    return {
      ...authResult,
      recoveredOrder: order,
    };
  }

  async claimOrder(orderId: string, user: AuthenticatedUser) {
    if (user.sessionLevel !== 'verified') {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'VERIFY_REQUIRED',
        message: 'Verify your phone number to claim this order',
      });
    }

    const order = await this.orderModel.findById(orderId).lean();
    if (!order) throw new NotFoundException('Order not found');

    if (order.customerId && String(order.customerId) !== user.userId) {
      throw new ForbiddenException('Order belongs to another account');
    }

    const canClaim =
      (order.customerId && String(order.customerId) === user.userId) ||
      (order.claimedByUserId && String(order.claimedByUserId) === user.userId) ||
      (order.placedBySessionId && order.placedBySessionId === user.sessionId);

    if (!canClaim) {
      throw new ForbiddenException('You are not authorized to claim this order');
    }

    const updated = await this.orderModel
      .findOneAndUpdate(
        {
          _id: orderId,
          $or: [{ customerId: null }, { customerId: { $exists: false } }, { customerId: user.userId }],
        },
        {
          $set: {
            customerId: user.userId,
            claimedByUserId: user.userId,
            claimedAt: order.claimedAt ?? new Date(),
            claimedBySessionId: user.sessionId,
          },
        },
        { new: true },
      )
      .lean();

    if (!updated) throw new NotFoundException('Order not found');
    return updated;
  }

  async adminCorrectPhone(orderId: string, rawPhone: string, actorId: string) {
    const cleanPhone = normalizePakistaniPhone(rawPhone);
    if (!cleanPhone || !isValidCanonicalPakistaniPhone(cleanPhone)) {
      throw new BadRequestException('A valid 11-digit Pakistani mobile number is required');
    }

    const existing = await this.orderModel.findById(orderId).lean();
    if (!existing) throw new NotFoundException('Order not found');

    const updated = await this.orderModel
      .findByIdAndUpdate(
        orderId,
        {
          $set: { contactPhone: cleanPhone },
          $push: {
            statusHistory: {
              status: existing.status,
              by: actorId,
              at: new Date(),
              note: `Contact phone updated by staff`,
            },
          },
        },
        { new: true },
      )
      .lean();

    await this.audit
      ?.record({
        actorId,
        action: 'order:correct_contact_phone',
        targetId: orderId,
        before: { contactPhone: existing.contactPhone },
        after: { contactPhone: cleanPhone },
      })
      .catch(() => {});

    return updated;
  }
}
