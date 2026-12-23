import { PaymentMethod, PaymentStatus } from '@fastfood/shared-types';

export interface CreatePaymentIntentInput {
  orderId: string;
  orderNumber: string;
  amountPaisa: number;
  customerPhone?: string;
}

export interface PaymentIntentResult {
  intentId: string;
  provider: PaymentMethod;
  status: PaymentStatus;
  amountPaisa: number;
  redirectUrl?: string;
  expiresAt?: string;
}

export interface PaymentWebhookResult {
  provider: PaymentMethod;
  eventId: string;
  intentId: string;
  externalTxId?: string;
  status: PaymentStatus;
  amountPaisa: number;
}

export interface PaymentReconciliationSummary {
  totalGrossPaisa: number;
  totalRefundedPaisa: number;
  netCollectedPaisa: number;
  count: number;
}

export interface PaymentProvider {
  readonly method: PaymentMethod;
  createIntent(input: CreatePaymentIntentInput): Promise<PaymentIntentResult>;
  confirm(intentId: string, externalTxId?: string): Promise<{ status: PaymentStatus; externalTxId?: string }>;
  refund(input: {
    intentId: string;
    externalTxId?: string;
    amountPaisa: number;
    reason?: string;
  }): Promise<{ status: PaymentStatus; refundId: string }>;
  handleWebhook(
    payload: Record<string, unknown>,
    signature: string,
    rawBody: string,
  ): PaymentWebhookResult;
  reconcile(
    transactions: { amountPaisa: number; refundedPaisa?: number; status: PaymentStatus }[],
  ): PaymentReconciliationSummary;
}
