import { formatMoneyCompact } from '@fastfood/utils';
import { SlideToConfirm } from '@/components/SlideToConfirm';
import { CashExceptionSheet } from '@/components/CashExceptionSheet';

interface RiderStickyActionsFooterProps {
  order: any;
  isTerminal: boolean;
  isPickedUp: boolean;
  pickingUp: boolean;
  delivering: boolean;
  otpInput: string;
  cashEnteredPaisa: number;
  cashExceptionState: { expectedPaisa: number; offeredPaisa: number } | null;
  onBackToDashboard: () => void;
  onMarkPickedUp: () => void;
  onMarkDelivered: () => void;
  onOpenCashException: (state: { expectedPaisa: number; offeredPaisa: number }) => void;
  onCloseCashException: () => void;
  onCashExceptionSubmitted: () => void;
  onOpenFailedModal: () => void;
}

export function RiderStickyActionsFooter({
  order,
  isTerminal,
  isPickedUp,
  pickingUp,
  delivering,
  otpInput,
  cashEnteredPaisa,
  cashExceptionState,
  onBackToDashboard,
  onMarkPickedUp,
  onMarkDelivered,
  onOpenCashException,
  onCloseCashException,
  onCashExceptionSubmitted,
  onOpenFailedModal,
}: RiderStickyActionsFooterProps) {
  return (
    <div
      style={{
        padding: '12px 16px calc(12px + env(safe-area-inset-bottom, 0px))',
        background: 'var(--bg-surface)',
        borderTop: '1px solid var(--border)',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        boxShadow: 'var(--shadow-nav)',
      }}
    >
      {isTerminal ? (
        <button
          type="button"
          onClick={onBackToDashboard}
          style={{
            width: '100%',
            height: 48,
            borderRadius: 12,
            border: 'none',
            background: 'var(--action-bg)',
            color: 'var(--action-fg)',
            fontSize: 14,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          Back to Dispatch Dashboard
        </button>
      ) : !isPickedUp ? (
        <SlideToConfirm
          label="Slide to Confirm Pickup"
          onConfirm={onMarkPickedUp}
          loading={pickingUp}
          variant="action"
        />
      ) : (
        <>
          <SlideToConfirm
            label="Slide to Complete Delivery"
            onConfirm={onMarkDelivered}
            loading={delivering}
            disabled={delivering || otpInput.trim().length !== 6}
            variant="success"
          />

          {order.cashException?.status === 'open' && (
            <div
              style={{
                padding: '8px 12px',
                borderRadius: 10,
                background: 'var(--warn-bg, rgba(245, 158, 11, 0.14))',
                color: 'var(--warn)',
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              Cash shortage reported ({formatMoneyCompact(order.cashException.offeredPaisa ?? 0)} offered) — awaiting admin decision.
            </div>
          )}

          <button
            type="button"
            onClick={() =>
              onOpenCashException({
                expectedPaisa: Number(order.totalPaisa ?? 0),
                offeredPaisa: Math.max(0, cashEnteredPaisa),
              })
            }
            disabled={delivering}
            style={{
              width: '100%',
              height: 36,
              borderRadius: 10,
              border: '1px solid var(--warn)',
              background: 'none',
              color: 'var(--warn)',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Report Cash Shortage / Issue
          </button>

          <button
            type="button"
            onClick={onOpenFailedModal}
            disabled={delivering}
            style={{
              width: '100%',
              height: 40,
              borderRadius: 10,
              border: 'none',
              background: 'none',
              color: 'var(--bad)',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
              marginTop: 2,
            }}
          >
            Report Delivery Issue / Failed...
          </button>

          {cashExceptionState && (
            <CashExceptionSheet
              orderId={order._id}
              orderNumber={order.orderNumber}
              expectedPaisa={cashExceptionState.expectedPaisa}
              initialOfferedPaisa={cashExceptionState.offeredPaisa}
              onSubmitted={onCashExceptionSubmitted}
              onClose={onCloseCashException}
            />
          )}
        </>
      )}
    </div>
  );
}
