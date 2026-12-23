import { useState, useEffect, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { isValidPakistaniPhoneInput, normalizePakistaniPhone } from '@fastfood/utils';
import api from '@/lib/api';
import { QK } from '@/api/queryKeys';
import { isAndroid } from '@/lib/platform';
import {
  getOrCreateDeviceId,
  getOrCreateSessionId,
  readTrustedDeviceToken,
  writeTrustedDeviceToken,
} from '@/lib/session';
import { useAppConfig } from '@/hooks/useAppConfig';
import { useAuthStore, type User } from '@/store/auth.store';
import { Icon } from '@/components/Icon';
import styles from './GuestSignInModal.module.css';

interface Props {
  isOpen: boolean;
  phone?: string;
  name?: string;
  title?: string;
  subtitle?: string;
  requireVerified?: boolean;
  onClose: () => void;
  onSuccess: (user?: User) => void;
}

export function GuestSignInModal({
  isOpen,
  phone: initialPhone = '',
  name: initialName = '',
  title = 'Continue with Phone',
  subtitle,
  requireVerified = false,
  onClose,
  onSuccess,
}: Props) {
  const qc = useQueryClient();
  const { data: appConfig } = useAppConfig();
  const { setAuthSession, setCustomerProfile } = useAuthStore();
  const [phone, setPhone] = useState(initialPhone);
  const [name, setName] = useState(initialName);
  const [otpCode, setOtpCode] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [step, setStep] = useState<'details' | 'otp' | 'pin'>('details');
  const [resendIn, setResendIn] = useState(0);
  const [loading, setLoading] = useState(false);

  const otpRequired = requireVerified || Boolean(appConfig?.otpVerificationRequired);

  useEffect(() => {
    if (isOpen) {
      setPhone(initialPhone);
      setName(initialName);
      setOtpCode('');
      setPinCode('');
      setStep('details');
      setResendIn(0);
    }
  }, [isOpen, initialPhone, initialName]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setInterval(() => setResendIn((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [resendIn]);

  if (!isOpen) return null;

  const normalizedPhone = normalizePakistaniPhone(phone.trim());
  const platform = isAndroid() ? 'android' : 'web';

  const requestOtp = async (targetPhone: string) => {
    await api.post('/auth/otp/request', { phone: targetPhone });
    setStep('otp');
    setOtpCode('');
    setResendIn(60);
    toast.success('Verification code sent to your phone');
  };

  const finishAuth = async (data: any, fallbackName: string, canonicalPhone: string) => {
    if (data.deviceToken) {
      await writeTrustedDeviceToken(data.deviceToken);
    }
    setAuthSession(data, canonicalPhone);
    setCustomerProfile({
      name: data.user?.name || fallbackName,
      phone: data.sessionLevel === 'verified' ? data.user?.phone || canonicalPhone : canonicalPhone,
    });
    void qc.invalidateQueries({ queryKey: QK.myOrders });
    void qc.invalidateQueries({ queryKey: QK.profile });
    toast.success(data.sessionLevel === 'verified' ? 'Phone verified!' : 'Ready to order!');
    onSuccess(data.user);
    onClose();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanPhone = normalizedPhone;
    const cleanName = name.trim();

    if (step === 'details' && !cleanName) {
      toast.error('Please enter your name');
      return;
    }
    if (!isValidPakistaniPhoneInput(phone)) {
      toast.error('Please enter a valid 11-digit Pakistani mobile number (e.g. 03001234567)');
      return;
    }

    setLoading(true);
    try {
      const deviceId = getOrCreateDeviceId();
      const sessionId = getOrCreateSessionId();

      if (step === 'otp') {
        if (!/^\d{6}$/.test(otpCode.trim())) {
          toast.error('Enter the 6-digit verification code');
          return;
        }
        const { data } = await api.post('/auth/otp/verify', {
          phone: cleanPhone,
          code: otpCode.trim(),
          name: cleanName || undefined,
          sessionId,
          deviceId,
          platform,
        });
        await finishAuth(data, cleanName, cleanPhone);
        return;
      }

      if (step === 'pin') {
        if (!/^\d{4,6}$/.test(pinCode.trim())) {
          toast.error('Enter your 4 to 6 digit account PIN');
          return;
        }
        const { data } = await api.post('/auth/pin/verify', {
          phone: cleanPhone,
          pin: pinCode.trim(),
          sessionId,
          deviceId,
          platform,
        });
        await finishAuth(data, cleanName, cleanPhone);
        return;
      }

      if (otpRequired) {
        await requestOtp(cleanPhone);
        return;
      }

      const deviceToken = await readTrustedDeviceToken();
      try {
        const { data } = await api.post('/auth/guest', {
          phone: cleanPhone,
          name: cleanName,
          deviceId,
          sessionId,
          platform,
          ...(deviceToken ? { deviceToken } : {}),
        });
        await finishAuth(data, cleanName, cleanPhone);
      } catch (guestErr: any) {
        const status = guestErr?.response?.status;
        const msg = String(guestErr?.response?.data?.message || '').toLowerCase();
        if (status === 403 && msg.includes('otp')) {
          await requestOtp(cleanPhone);
          return;
        }
        throw guestErr;
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? 'Could not continue. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (resendIn > 0 || loading) return;
    setLoading(true);
    try {
      await requestOtp(normalizedPhone);
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? 'Failed to resend code');
    } finally {
      setLoading(false);
    }
  };

  const resolvedSubtitle =
    subtitle ??
    (step === 'otp'
      ? `Enter the 6-digit code sent to ${normalizedPhone}.`
      : step === 'pin'
        ? `Enter your 4–6 digit PIN for ${normalizedPhone}.`
        : otpRequired
          ? 'Enter your name and mobile number. We will send a 6-digit verification code.'
          : 'Enter your name and phone number to continue.');

  return (
    <div className={styles.scrim} onClick={onClose} aria-hidden="true">
      <div
        className={styles.modal}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className={styles.header}>
          <h2 className={styles.title}>
            {step === 'otp' ? 'Verify Phone Number' : step === 'pin' ? 'Sign In with PIN' : title}
          </h2>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label="Close"
          >
            <Icon name="close" size={16} />
          </button>
        </div>

        <p className={styles.subtitle}>{resolvedSubtitle}</p>

        <form onSubmit={handleSubmit} className={styles.inputGroup}>
          {step === 'details' ? (
            <>
              <label className={styles.label} htmlFor="guest-name">
                Name
              </label>
              <input
                id="guest-name"
                type="text"
                className={styles.input}
                placeholder="Ali Ahmed"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
                required
              />

              <label className={styles.label} htmlFor="guest-phone">
                Phone Number
              </label>
              <input
                id="guest-phone"
                type="tel"
                className={styles.input}
                placeholder="03001234567"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />

              <button
                type="submit"
                className={styles.submitBtn}
                disabled={loading || !name.trim() || !phone.trim()}
              >
                {loading
                  ? otpRequired
                    ? 'Sending code…'
                    : 'Continuing…'
                  : otpRequired
                    ? 'Send Verification Code'
                    : 'Continue'}
              </button>

              {requireVerified && (
                <button
                  type="button"
                  className={styles.linkBtn}
                  onClick={() => setStep('pin')}
                  disabled={loading}
                >
                  Have a PIN? Sign in with PIN instead
                </button>
              )}
            </>
          ) : step === 'pin' ? (
            <>
              <label className={styles.label} htmlFor="guest-pin">
                4–6 Digit PIN
              </label>
              <input
                id="guest-pin"
                type="password"
                inputMode="numeric"
                className={`${styles.input} ${styles.otpInput}`}
                placeholder="••••"
                value={pinCode}
                onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                maxLength={6}
                required
              />

              <button
                type="submit"
                className={styles.submitBtn}
                disabled={loading || pinCode.trim().length < 4}
              >
                {loading ? 'Verifying PIN…' : 'Verify PIN'}
              </button>

              <div className={styles.otpActions}>
                <button
                  type="button"
                  className={styles.linkBtn}
                  onClick={() => setStep('details')}
                  disabled={loading}
                >
                  Back
                </button>
                <button
                  type="button"
                  className={styles.linkBtn}
                  onClick={() => void handleResend()}
                  disabled={loading}
                >
                  Send OTP instead
                </button>
              </div>
            </>
          ) : (
            <>
              <label className={styles.label} htmlFor="guest-otp">
                6-Digit Code
              </label>
              <input
                id="guest-otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                className={`${styles.input} ${styles.otpInput}`}
                placeholder="123456"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                maxLength={6}
                required
              />

              <button
                type="submit"
                className={styles.submitBtn}
                disabled={loading || otpCode.trim().length < 6}
              >
                {loading ? 'Verifying…' : 'Verify & Continue'}
              </button>

              <div className={styles.otpActions}>
                <button
                  type="button"
                  className={styles.linkBtn}
                  onClick={() => setStep('details')}
                  disabled={loading}
                >
                  Change phone
                </button>
                <button
                  type="button"
                  className={styles.linkBtn}
                  onClick={() => setStep('pin')}
                  disabled={loading}
                >
                  Use PIN
                </button>
                <button
                  type="button"
                  className={styles.linkBtn}
                  onClick={() => void handleResend()}
                  disabled={resendIn > 0 || loading}
                >
                  {resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend code'}
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
