import { BadRequestException, Injectable } from '@nestjs/common';
import { PaymentMethod, PaymentStatus } from '@fastfood/shared-types';
import type {
  CreatePaymentIntentInput,
  PaymentIntentResult,
  PaymentProvider,
  PaymentReconciliationSummary,
  PaymentWebhookResult,
} from '../payment-provider.interface';

@Injectable()
export class CodPaymentProvider implements PaymentProvider {
  readonly method = PaymentMethod.COD;

  async createIntent(input: CreatePaymentIntentInput): Promise<PaymentIntentResult> {
    return {
      intentId: `cod:${input.orderId}`,
      provider: PaymentMethod.COD,
      status: PaymentStatus.PENDING,
      amountPaisa: input.amountPaisa,
    };
  }

  async confirm(intentId: string, externalTxId?: string) {
    return { status: PaymentStatus.COLLECTED, externalTxId: externalTxId ?? intentId };
  }

  async refund(): Promise<{ status: PaymentStatus; refundId: string }> {
    throw new BadRequestException('COD orders are refunded manually via doorstep or customer support');
  }

  handleWebhook(): PaymentWebhookResult {
    throw new BadRequestException('COD provider does not accept external webhooks');
  }

  reconcile(
    transactions: { amountPaisa: number; refundedPaisa?: number; status: PaymentStatus }[],
  ): PaymentReconciliationSummary {
    let totalGrossPaisa = 0;
    for (const tx of transactions) {
      if (tx.status === PaymentStatus.COLLECTED || tx.status === PaymentStatus.SETTLED) {
        totalGrossPaisa += Math.max(0, Number(tx.amountPaisa || 0));
      }
    }
    return {
      totalGrossPaisa,
      totalRefundedPaisa: 0,
      netCollectedPaisa: totalGrossPaisa,
      count: transactions.length,
    };
  }
}
