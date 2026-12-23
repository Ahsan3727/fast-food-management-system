import { createHmac } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { PaymentMethod, PaymentStatus, Role } from '@fastfood/shared-types';
import { CodPaymentProvider } from './providers/cod.provider';
import { DigitalWalletPaymentProvider } from './providers/digital-wallet.provider';
import { PaymentsService } from './payments.service';
import { PaymentsController } from './payments.controller';

describe('WP-23 PaymentProvider Abstraction (COD Default + Digital Wallets)', () => {
  const secret = 'test-webhook-signing-secret-1234';

  function createService(onlineEnabled = false) {
    const txs: any[] = [];
    const orders = new Map<string, any>([
      [
        'ord-1',
        {
          _id: 'ord-1',
          orderNumber: 'FD-200',
          totalPaisa: 85000,
          customerId: 'cust-1',
          placedBySessionId: 'sid-1',
          contactPhone: '+923001234567',
        },
      ],
    ]);

    const txModel: any = jest.fn().mockImplementation((doc) => ({
      ...doc,
      save: jest.fn().mockImplementation(async () => {
        const saved = { ...doc, _id: `tx-${txs.length + 1}`, webhookEventIds: [], refundedPaisa: 0 };
        txs.push(saved);
        return saved;
      }),
    }));
    txModel.findOne = jest.fn().mockImplementation((q) => ({
      lean: jest.fn().mockImplementation(async () => {
        if (q.intentId) return txs.find((t) => t.intentId === q.intentId) ?? null;
        return (
          txs.find((t) => t.orderId === q.orderId && (q.method ? t.method === q.method : true)) ??
          null
        );
      }),
    }));
    txModel.findOneAndUpdate = jest.fn().mockImplementation((q, upd) => ({
      lean: jest.fn().mockImplementation(async () => {
        const match = txs.find((t) => t._id === q._id);
        if (!match) return null;
        if (q.webhookEventIds?.$ne && match.webhookEventIds.includes(q.webhookEventIds.$ne)) return null;
        if (q.status?.$ne && match.status === q.status.$ne) return null;
        Object.assign(match, upd.$set || {});
        if (upd.$addToSet?.webhookEventIds) match.webhookEventIds.push(upd.$addToSet.webhookEventIds);
        if (upd.$inc?.refundedPaisa) match.refundedPaisa += upd.$inc.refundedPaisa;
        return { ...match };
      }),
    }));
    txModel.find = jest.fn().mockImplementation(() => ({
      lean: jest.fn().mockResolvedValue([...txs]),
    }));

    const orderModel: any = {
      findById: jest.fn().mockImplementation((id) => ({
        lean: jest.fn().mockResolvedValue(orders.get(id) ?? null),
      })),
      updateOne: jest.fn().mockResolvedValue({}),
    };

    const cfg = {
      get: jest.fn((key: string) => {
        if (key === 'ONLINE_PAYMENTS_ENABLED') return onlineEnabled ? 'true' : 'false';
        if (key === 'PAYMENT_WEBHOOK_SECRET') return secret;
        return undefined;
      }),
    } as unknown as ConfigService;

    const audit: any = { record: jest.fn().mockResolvedValue(undefined) };
    const svc = new PaymentsService(txModel, orderModel, cfg, audit);
    return { svc, ctrl: new PaymentsController(svc), orderModel, audit };
  }

  it('defaults strictly to COD when ONLINE_PAYMENTS_ENABLED is false and blocks digital intents', async () => {
    const { svc, ctrl } = createService(false);
    expect(ctrl.getEnabledMethods()).toEqual({
      onlinePaymentsEnabled: false,
      methods: [PaymentMethod.COD],
    });

    await expect(
      svc.createIntentForOrder('ord-1', PaymentMethod.EASYPAISA, {
        sub: 'cust-1',
        userId: 'cust-1',
        role: Role.CUSTOMER,
        sessionId: 'sid-1',
        sessionLevel: 'verified',
      }),
    ).rejects.toThrow(/disabled/i);
  });

  it('verifies HMAC webhook signatures, enforces idempotency, refunds, and reconciles wallets', async () => {
    const { ctrl, orderModel, audit } = createService(true);
    expect(ctrl.getEnabledMethods().methods).toEqual([
      PaymentMethod.COD,
      PaymentMethod.EASYPAISA,
      PaymentMethod.JAZZCASH,
    ]);

    const tx = await ctrl.createIntent(
      { orderId: 'ord-1', method: PaymentMethod.EASYPAISA },
      { user: { sub: 'cust-1', userId: 'cust-1', role: Role.CUSTOMER, sessionId: 'sid-1', sessionLevel: 'verified' } },
    );
    expect(tx.intentId).toMatch(/^easypaisa_/);

    const webhookPayload = {
      eventId: 'evt-1',
      intentId: tx.intentId,
      externalTxId: 'ep-999',
      status: 'collected',
      amountPaisa: 85000,
    };
    const rawBody = JSON.stringify(webhookPayload);
    const sig = createHmac('sha256', secret).update(rawBody).digest('hex');

    await expect(
      ctrl.handleWebhook('easypaisa', webhookPayload, 'bad-sig', { rawBody }),
    ).rejects.toThrow(/signature/i);

    const firstWebhook = await ctrl.handleWebhook('easypaisa', webhookPayload, sig, { rawBody });
    expect(firstWebhook.idempotent).toBe(false);
    expect(firstWebhook.transaction.status).toBe(PaymentStatus.COLLECTED);
    expect(orderModel.updateOne).toHaveBeenCalled();

    const replayWebhook = await ctrl.handleWebhook('easypaisa', webhookPayload, sig, { rawBody });
    expect(replayWebhook.idempotent).toBe(true);

    const refund = await ctrl.refundOrderPayment(
      'ord-1',
      { reason: 'Customer double billed' },
      { user: { sub: 'adm-1', userId: 'adm-1', role: Role.ADMIN, sessionId: 's-adm', sessionLevel: 'verified' } },
    );
    expect(refund.transaction.status).toBe(PaymentStatus.REFUNDED);
    expect(audit.record).toHaveBeenCalled();

    const recon = await ctrl.getReconciliation({ days: 1 });
    expect(recon.totalTransactions).toBe(1);
    expect(recon.byMethod.easypaisa.netCollectedPaisa).toBe(0);
    expect(() => ctrl.handleWebhook('unknown', {}, '', {} as any)).toThrow(/Unknown payment provider/i);
  });

  it('covers CodPaymentProvider and DigitalWalletPaymentProvider edge paths', async () => {
    const cod = new CodPaymentProvider();
    const codIntent = await cod.createIntent({ orderId: 'o1', orderNumber: 'FD-1', amountPaisa: 50000 });
    expect(codIntent.intentId).toBe('cod:o1');
    await expect(cod.confirm('cod:o1')).resolves.toEqual({
      status: PaymentStatus.COLLECTED,
      externalTxId: 'cod:o1',
    });
    await expect(cod.refund()).rejects.toThrow(/COD orders/);
    expect(() => cod.handleWebhook()).toThrow(/does not accept/);
    expect(
      cod.reconcile([
        { amountPaisa: 50000, status: PaymentStatus.COLLECTED },
        { amountPaisa: 10000, status: PaymentStatus.PENDING },
      ]).totalGrossPaisa,
    ).toBe(50000);

    const wallet = new DigitalWalletPaymentProvider(
      PaymentMethod.JAZZCASH,
      () => secret,
      () => 'https://pay.example.com/',
    );
    await expect(
      wallet.createIntent({ orderId: 'o1', orderNumber: 'FD-1', amountPaisa: 0 }),
    ).rejects.toThrow(/positive integer/);
    const jcIntent = await wallet.createIntent({
      orderId: 'o1',
      orderNumber: 'FD-1',
      amountPaisa: 45000,
    });
    expect(jcIntent.redirectUrl).toContain('https://pay.example.com/pay/jazzcash/');
    await expect(wallet.confirm('jc_1')).resolves.toEqual({
      status: PaymentStatus.COLLECTED,
      externalTxId: 'tx_jc_1',
    });
    await expect(wallet.refund({ intentId: 'jc_1', amountPaisa: 0 })).rejects.toThrow(/positive integer/);
    expect(
      (await wallet.refund({ intentId: 'jc_1', amountPaisa: 45000 })).status,
    ).toBe(PaymentStatus.REFUNDED);

    const badWallet = new DigitalWalletPaymentProvider(PaymentMethod.EASYPAISA, () => 'short');
    expect(() => badWallet.handleWebhook({}, '', '{}')).toThrow(/not configured/);

    const failBody = JSON.stringify({ eventId: 'e2', intentId: 'jc_1', status: 'declined', amountPaisa: 45000 });
    const failSig = createHmac('sha256', secret).update(failBody).digest('hex');
    expect(wallet.handleWebhook(JSON.parse(failBody), failSig, failBody).status).toBe(
      PaymentStatus.FAILED,
    );
  });
});
