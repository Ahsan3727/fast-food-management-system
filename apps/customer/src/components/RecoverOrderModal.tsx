import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { isValidPakistaniPhoneInput, normalizePakistaniPhone } from '@fastfood/utils';
import api from '@/lib/api';
import { QK } from '@/api/queryKeys';
import { isAndroid } from '@/lib/platform';
import { getOrCreateDeviceId, getOrCreateSessionId, writeTrustedDeviceToken } from '@/lib/session';
import { useAuthStore } from '@/store/auth.store';
import { Icon } from '@/components/Icon';
import styles from './GuestSignInModal.module.css';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export function RecoverOrderModal({ isOpen, onClose }: Props) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { setAuthSession } = useAuthStore();

  const [phone, setPhone] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'request' | 'verify'>('request');
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const cleanPhone = normalizePakistaniPhone(phone.trim());
  const cleanOrderNumber = orderNumber.trim().toUpperCase();

  const handleRequest = async (e: FormEvent) => {
    e.preventDefault();
    if (!isValidPakistaniPhoneInput(phone)) {
      toast.error('Enter a valid 11-digit Pakistani mobile number');
      return;
    }
    if (!cleanOrderNumber) {
      toast.error('Enter your order number (e.g. FD-1042)');
      return;
    }
    setLoading(true);
    try {
      await api.post('/orders/recover/request', {
        phone: cleanPhone,
        orderNumber: cleanOrderNumber,
      });
      toast.success('Verification code sent if matching order found');
      setStep('verify');
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? 'Could not request order recovery');
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) {
      toast.error('Enter the 6-digit OTP code');
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.post('/orders/recover/verify', {
        phone: cleanPhone,
        orderNumber: cleanOrderNumber,
        code: code.trim(),
        sessionId: getOrCreateSessionId(),
        deviceId: getOrCreateDeviceId(),
        platform: isAndroid() ? 'android' : 'web',
      });
      if (data.deviceToken) {
        await writeTrustedDeviceToken(data.deviceToken);
      }
      setAuthSession(data, cleanPhone);
      void qc.invalidateQueries({ queryKey: QK.myOrders });
      void qc.invalidateQueries({ queryKey: QK.activeOrders });
      toast.success('Order recovered!');
      onClose();
      if (data.recoveredOrder?._id) {
        navigate(`/orders/${data.recoveredOrder._id}/track`);
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? 'Invalid code or order details');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.scrim} onClick={onClose} aria-hidden="true">
      <div
        className={styles.modal}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Find my order"
      >
        <div className={styles.header}>
          <h2 className={styles.title}>Find My Order</h2>
          <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </div>

        <p className={styles.subtitle}>
          {step === 'request'
            ? 'Enter the phone number and order number from your receipt to restore tracking on this device.'
            : `Enter the 6-digit verification code sent to ${cleanPhone}.`}
        </p>

        <form onSubmit={step === 'request' ? handleRequest : handleVerify} className={styles.inputGroup}>
          {step === 'request' ? (
            <>
              <label className={styles.label} htmlFor="recover-phone">Phone Number</label>
              <input
                id="recover-phone"
                type="tel"
                className={styles.input}
                placeholder="03001234567"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />
              <label className={styles.label} htmlFor="recover-order-no">Order Number</label>
              <input
                id="recover-order-no"
                type="text"
                className={styles.input}
                placeholder="FD-1042"
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value)}
                required
              />
              <button type="submit" className={styles.submitBtn} disabled={loading}>
                {loading ? 'Checking…' : 'Send Recovery Code'}
              </button>
            </>
          ) : (
            <>
              <label className={styles.label} htmlFor="recover-code">6-Digit Verification Code</label>
              <input
                id="recover-code"
                type="text"
                inputMode="numeric"
                className={`${styles.input} ${styles.otpInput}`}
                placeholder="123456"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                maxLength={6}
                required
              />
              <button type="submit" className={styles.submitBtn} disabled={loading || code.length < 6}>
                {loading ? 'Verifying…' : 'Restore Order'}
              </button>
              <button type="button" className={styles.linkBtn} onClick={() => setStep('request')}>
                Back
              </button>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
