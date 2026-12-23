import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import { Model } from 'mongoose';
import { PaymentMethod, PaymentStatus } from '@fastfood/shared-types';
import { AuditService } from '../audit/audit.module';
import { Order, OrderDocument } from '../orders/order.schema';
import { assertCustomerAccess } from '../orders/order-owner';
import type { AuthenticatedUser } from '../auth/types/authenticated-user';
import {
  PaymentTransaction,
  PaymentTransactionDocument,
} from './payment-transaction.schema';
import type { PaymentProvider } from './payment-provider.interface';
import { CodPaymentProvider } from './providers/cod.provider';
import { DigitalWalletPaymentProvider } from './providers/digital-wallet.provider';

@Injectable()
export class PaymentsService {
  private readonly providers: Map<PaymentMethod, PaymentProvider>;

  constructor(
    @InjectModel(PaymentTransaction.name)
    private readonly txModel: Model<PaymentTransactionDocument>,
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    @Optional() private readonly config?: ConfigService,
    @Optional() private readonly audit?: AuditService,
  ) {
    const webhookSecret = () =>
      this.config?.get<string>('PAYMENT_WEBHOOK_SECRET') ||
      process.env.PAYMENT_WEBHOOK_SECRET ||
      '';
    const checkoutUrl = () =>
      this.config?.get<string>('PAYMENT_CHECKOUT_URL') ||
      process.env.PAYMENT_CHECKOUT_URL ||
      '';

    this.providers = new Map<PaymentMethod, PaymentProvider>([
      [PaymentMethod.COD, new CodPaymentProvider()],
      [
        PaymentMethod.EASYPAISA,
        new DigitalWalletPaymentProvider(PaymentMethod.EASYPAISA, webhookSecret, checkoutUrl),
      ],
      [
        PaymentMethod.JAZZCASH,
        new DigitalWalletPaymentProvider(PaymentMethod.JAZZCASH, webhookSecret, checkoutUrl),
      ],
    ]);
  }

  getEnabledMethods(): { onlinePaymentsEnabled: boolean; methods: PaymentMethod[] } {
    const onlineEnabled =
      (this.config?.get<string>('ONLINE_PAYMENTS_ENABLED') ??
        process.env.ONLINE_PAYMENTS_ENABLED) === 'true';
    const methods: PaymentMethod[] = [PaymentMethod.COD];
    if (onlineEnabled) {
      if (
        (this.config?.get<string>('EASYPAISA_ENABLED') ?? process.env.EASYPAISA_ENABLED) !==
        'false'
      ) {
        methods.push(PaymentMethod.EASYPAISA);
      }
      if (
        (this.config?.get<string>('JAZZCASH_ENABLED') ?? process.env.JAZZCASH_ENABLED) !==
        'false'
      ) {
        methods.push(PaymentMethod.JAZZCASH);
      }
    }
    return { onlinePaymentsEnabled: onlineEnabled, methods };
  }

  isMethodEnabled(method: PaymentMethod): boolean {
    return this.getEnabledMethods().methods.includes(method);
  }

  private getProvider(method: PaymentMethod): PaymentProvider {
    const provider = this.providers.get(method);
    if (!provider) throw new BadRequestException(`Unsupported payment method: ${method}`);
    return provider;
  }

  async createIntentForOrder(
    orderId: string,
    method: PaymentMethod,
    caller: AuthenticatedUser,
  ) {
    if (!this.isMethodEnabled(method)) {
      throw new BadRequestException(`Payment method '${method}' is currently disabled`);
    }
    const order = await this.orderModel.findById(orderId).lean();
    if (!order) throw new NotFoundException('Order not found');
    assertCustomerAccess(order, caller);

    const existing = await this.txModel.findOne({ orderId, method }).lean();
    if (existing) return existing;

    const provider = this.getProvider(method);
    const intent = await provider.createIntent({
      orderId,
      orderNumber: order.orderNumber,
      amountPaisa: Number(order.totalPaisa ?? 0),
      customerPhone: order.contactPhone,
    });

    const created = await new this.txModel({
      orderId,
      orderNumber: order.orderNumber,
      method,
      intentId: intent.intentId,
      amountPaisa: intent.amountPaisa,
      status: intent.status,
    }).save();
    return typeof created?.toObject === 'function' ? created.toObject() : created;
  }

  async processWebhook(
    method: PaymentMethod,
    payload: Record<string, unknown>,
    signature: string,
    rawBody: string,
  ) {
    const provider = this.getProvider(method);
    const parsed = provider.handleWebhook(payload, signature, rawBody);

    const tx = await this.txModel.findOne({ intentId: parsed.intentId }).lean();
    if (!tx) throw new NotFoundException('Payment intent not found');

    if (Array.isArray(tx.webhookEventIds) && tx.webhookEventIds.includes(parsed.eventId)) {
      return { idempotent: true, transaction: tx };
    }

    const updated = await this.txModel
      .findOneAndUpdate(
        { _id: tx._id, webhookEventIds: { $ne: parsed.eventId } },
        {
          $set: {
            status: parsed.status,
            ...(parsed.externalTxId ? { externalTxId: parsed.externalTxId } : {}),
          },
          $addToSet: { webhookEventIds: parsed.eventId },
        },
        { new: true },
      )
      .lean();
    if (!updated) return { idempotent: true, transaction: tx };

    await this.orderModel
      .updateOne(
        { _id: tx.orderId },
        {
          $set: {
            'payment.method': tx.method,
            'payment.status': parsed.status,
            ...(parsed.status === PaymentStatus.COLLECTED || parsed.status === PaymentStatus.SETTLED
              ? { 'payment.amountCollectedPaisa': parsed.amountPaisa || tx.amountPaisa }
              : {}),
          },
        },
      )
      .catch(() => {});

    return { idempotent: false, transaction: updated };
  }

  async refundOrderPayment(
    orderId: string,
    adminId: string,
    amountPaisa?: number,
    reason?: string,
  ) {
    const tx = await this.txModel.findOne({ orderId }).lean();
    if (!tx) throw new NotFoundException('No online payment transaction found for this order');
    if (tx.status === PaymentStatus.REFUNDED) {
      throw new ConflictException('Payment has already been refunded');
    }
    const targetAmount = amountPaisa ?? tx.amountPaisa;
    if (targetAmount <= 0 || targetAmount > tx.amountPaisa - (tx.refundedPaisa ?? 0)) {
      throw new BadRequestException('Invalid refund amount');
    }

    const provider = this.getProvider(tx.method);
    const res = await provider.refund({
      intentId: tx.intentId,
      externalTxId: tx.externalTxId,
      amountPaisa: targetAmount,
      reason,
    });

    const updated = await this.txModel
      .findOneAndUpdate(
        { _id: tx._id, status: { $ne: PaymentStatus.REFUNDED } },
        {
          $set: { status: res.status, refundReason: reason?.trim() || 'Admin refund' },
          $inc: { refundedPaisa: targetAmount },
        },
        { new: true },
      )
      .lean();
    if (!updated) throw new ConflictException('Refund already processed');

    await this.orderModel
      .updateOne({ _id: orderId }, { $set: { 'payment.status': PaymentStatus.REFUNDED } })
      .catch(() => {});

    await this.audit
      ?.record({
        actorId: adminId,
        action: 'payment:refund',
        targetId: orderId,
        after: { refundId: res.refundId, amountPaisa: targetAmount, reason },
      })
      .catch(() => {});

    return { refundId: res.refundId, transaction: updated };
  }

  async getDailyReconciliation(days = 1) {
    const safeDays = Math.min(Math.max(Math.floor(days) || 1, 1), 90);
    const since = new Date(Date.now() - safeDays * 86_400_000);
    const rows = await this.txModel.find({ createdAt: { $gte: since } }).lean();
    const byMethod: Record<string, ReturnType<PaymentProvider['reconcile']>> = {};

    for (const [method, provider] of this.providers.entries()) {
      const subset = rows.filter((r) => r.method === method);
      byMethod[method] = provider.reconcile(subset);
    }
    return { rangeDays: safeDays, byMethod, totalTransactions: rows.length };
  }
}
