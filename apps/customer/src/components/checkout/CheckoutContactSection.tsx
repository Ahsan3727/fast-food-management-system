import type { FieldErrors, UseFormRegister } from 'react-hook-form';
import { isValidPakistaniPhoneInput, formatMoneyCompact } from '@fastfood/utils';

interface CheckoutContactSectionProps {
  storeClosed: boolean;
  appConfig: any;
  belowMinOrder: boolean;
  minOrderPaisa: number;
  subtotalPaisa: number;
  register: UseFormRegister<any>;
  errors: FieldErrors<any>;
  normalizedPreview: string;
}

export function CheckoutContactSection({
  storeClosed,
  appConfig,
  belowMinOrder,
  minOrderPaisa,
  subtotalPaisa,
  register,
  errors,
  normalizedPreview,
}: CheckoutContactSectionProps) {
  return (
    <>
      {storeClosed && (
        <div
          style={{
            padding: '12px 14px',
            borderRadius: 12,
            background: 'var(--bad-bg)',
            border: '1px solid var(--bad)',
            color: 'var(--bad)',
            fontSize: 13,
            fontWeight: 600,
            marginBottom: 16,
          }}
        >
          {appConfig?.closedReason || 'Store is currently closed and not accepting orders.'}
        </div>
      )}

      {appConfig?.busyMode && !storeClosed && (
        <div
          style={{
            padding: '10px 14px',
            borderRadius: 12,
            background: 'var(--warn-bg)',
            color: 'var(--warn)',
            fontSize: 12,
            fontWeight: 600,
            marginBottom: 16,
          }}
        >
          High kitchen demand — delivery estimates include +{appConfig.busyExtraMinutes ?? 15} min buffer.
        </div>
      )}

      {belowMinOrder && (
        <div
          style={{
            padding: '10px 14px',
            borderRadius: 12,
            background: 'var(--warn-bg)',
            color: 'var(--warn)',
            fontSize: 13,
            fontWeight: 600,
            marginBottom: 16,
          }}
        >
          Minimum order amount is {formatMoneyCompact(minOrderPaisa)}. Add{' '}
          {formatMoneyCompact(minOrderPaisa - subtotalPaisa)} more to proceed.
        </div>
      )}

      <div style={{ marginBottom: 20 }}>
        <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 10px', color: 'var(--text)' }}>
          Contact Information
        </h2>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 12 }}>
          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
              Full Name *
            </label>
            <input
              type="text"
              placeholder="e.g. Ali Khan"
              style={{
                width: '100%',
                height: 48,
                padding: '0 14px',
                borderRadius: 10,
                border: `1px solid ${errors.customerName ? 'var(--bad)' : 'var(--border)'}`,
                background: 'var(--bg-surface)',
                color: 'var(--text)',
                fontSize: 16,
              }}
              {...register('customerName', {
                required: 'Name is required',
                minLength: { value: 2, message: 'Name must be at least 2 characters' },
              })}
            />
            {errors.customerName && (
              <p style={{ fontSize: 12, color: 'var(--bad)', margin: '4px 0 0' }}>
                {String(errors.customerName.message)}
              </p>
            )}
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
              Phone Number *
            </label>
            <input
              type="tel"
              placeholder="e.g. 03001234567"
              style={{
                width: '100%',
                height: 48,
                padding: '0 14px',
                borderRadius: 10,
                border: `1px solid ${errors.customerPhone ? 'var(--bad)' : 'var(--border)'}`,
                background: 'var(--bg-surface)',
                color: 'var(--text)',
                fontSize: 16,
              }}
              {...register('customerPhone', {
                required: 'Phone number is required',
                validate: (v: string) =>
                  isValidPakistaniPhoneInput(v) ||
                  'Enter a valid Pakistani mobile number (e.g. 03001234567 or +92 300 1234567)',
              })}
            />
            {normalizedPreview && !errors.customerPhone && (
              <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '4px 0 0' }}>
                Will confirm as {normalizedPreview}
              </p>
            )}
            {errors.customerPhone && (
              <p style={{ fontSize: 12, color: 'var(--bad)', margin: '4px 0 0' }}>
                {String(errors.customerPhone.message)}
              </p>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
