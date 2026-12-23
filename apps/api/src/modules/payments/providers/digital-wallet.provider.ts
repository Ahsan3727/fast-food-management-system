import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import { PaymentMethod, PaymentStatus } from '@fastfood/shared-types';
import type {
  CreatePaymentIntentInput,
  PaymentIntentResult,
  PaymentProvider,
  PaymentReconciliationSummary,
  PaymentWebhookResult,
} from '../payment-provider.interface';

export class DigitalWalletPaymentProvider implements PaymentProvider {
  constructor(
    readonly method: PaymentMethod.EASYPAISA | PaymentMethod.JAZZCASH,
    private readonly secretProvider: () => string,
    private readonly checkoutBaseUrlProvider: () => string = () => '',
  ) {}

  async createIntent(input: CreatePaymentIntentInput): Promise<PaymentIntentResult> {
    if (!Number.isInteger(input.amountPaisa) || input.amountPaisa <= 0) {
      throw new BadRequestException('Payment amount must be a positive integer (paisa)');
    }
    const intentId = `${this.method}_${randomUUID()}`;
    const baseUrl = this.checkoutBaseUrlProvider().replace(/\/+$/, '');
    return {
      intentId,
      provider: this.method,
      status: PaymentStatus.PENDING,
      amountPaisa: input.amountPaisa,
      ...(baseUrl ? { redirectUrl: `${baseUrl}/pay/${this.method}/${intentId}` } : {}),
      expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    };
  }

  async confirm(intentId: string, externalTxId?: string) {
    return {
      status: PaymentStatus.COLLECTED,
      externalTxId: externalTxId ?? `tx_${intentId}`,
    };
  }

  async refund(input: {
    intentId: string;
    externalTxId?: string;
    amountPaisa: number;
    reason?: string;
  }) {
    if (!Number.isInteger(input.amountPaisa) || input.amountPaisa <= 0) {
      throw new BadRequestException('Refund amount must be positive integer paisa');
    }
    return {
      status: PaymentStatus.REFUNDED,
      refundId: `ref_${this.method}_${randomUUID()}`,
    };
  }

  handleWebhook(
    payload: Record<string, unknown>,
    signature: string,
    rawBody: string,
  ): PaymentWebhookResult {
    const secret = this.secretProvider();
    if (!secret || secret.length < 16) {
      throw new UnauthorizedException('Webhook secret not configured');
    }
    const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
    const cleanSig = String(signature || '').replace(/^sha256=/i, '').trim();
    const expectedBuf = Buffer.from(expected, 'utf8');
    const actualBuf = Buffer.from(cleanSig, 'utf8');
    if (
      expectedBuf.length !== actualBuf.length ||
      !timingSafeEqual(expectedBuf, actualBuf)
    ) {
      throw new UnauthorizedException('Invalid payment webhook signature');
    }

    const intentId = String(payload?.intentId || '').trim();
    const eventId = String(payload?.eventId || '').trim();
    if (!intentId || !eventId) {
      throw new BadRequestException('Webhook missing intentId or eventId');
    }

    const rawStatus = String(payload?.status || 'collected').toLowerCase();
    const status =
      rawStatus === 'settled'
        ? PaymentStatus.SETTLED
        : rawStatus === 'collected' || rawStatus === 'paid' || rawStatus === 'success'
          ? PaymentStatus.COLLECTED
          : rawStatus === 'refunded'
            ? PaymentStatus.REFUNDED
            : PaymentStatus.FAILED;

    return {
      provider: this.method,
      eventId,
      intentId,
      externalTxId: payload?.externalTxId ? String(payload.externalTxId) : undefined,
      status,
      amountPaisa: Math.max(0, Math.round(Number(payload?.amountPaisa || 0))),
    };
  }

  reconcile(
    transactions: { amountPaisa: number; refundedPaisa?: number; status: PaymentStatus }[],
  ): PaymentReconciliationSummary {
    let totalGrossPaisa = 0;
    let totalRefundedPaisa = 0;
    for (const tx of transactions) {
      if (
        tx.status === PaymentStatus.COLLECTED ||
        tx.status === PaymentStatus.SETTLED ||
        tx.status === PaymentStatus.REFUNDED
      ) {
        totalGrossPaisa += Math.max(0, Number(tx.amountPaisa || 0));
      }
      totalRefundedPaisa += Math.max(0, Number(tx.refundedPaisa || 0));
    }
    return {
      totalGrossPaisa,
      totalRefundedPaisa,
      netCollectedPaisa: Math.max(0, totalGrossPaisa - totalRefundedPaisa),
      count: transactions.length,
    };
  }
}
