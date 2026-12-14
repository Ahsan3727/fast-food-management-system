import { useState, useEffect, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';
import { Icon } from '@/components/Icon';
import styles from './GuestSignInModal.module.css';

interface Props {
  isOpen: boolean;
  phone?: string;
  name?: string;
  title?: string;
  subtitle?: string;
  onClose: () => void;
  onSuccess: () => void;
}

export function GuestSignInModal({
  isOpen,
  phone: initialPhone = '',
  name: initialName = '',
  title = 'Continue as Guest',
  subtitle = 'Enter your name and phone number to continue. No verification code is needed.',
  onClose,
  onSuccess,
}: Props) {
  const { setTokens, setUser, setCustomerProfile } = useAuthStore();
  const [phone, setPhone] = useState(initialPhone);
  const [name, setName] = useState(initialName);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPhone(initialPhone);
      setName(initialName);
    }
  }, [isOpen, initialPhone, initialName]);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanPhone = phone.trim();
    const cleanName = name.trim();

    if (!cleanName) {
      toast.error('Please enter your name');
      return;
    }
    if (!cleanPhone || cleanPhone.length < 7) {
      toast.error('Please enter a valid phone number');
      return;
    }

    setLoading(true);
    try {
      const { data } = await api.post('/auth/guest', { phone: cleanPhone, name: cleanName });

      setTokens(data.accessToken, data.refreshToken);
      if (data.user) setUser(data.user);
      setCustomerProfile({
        name: data.user?.name || cleanName,
        phone: cleanPhone,
      });

      toast.success('You are ready to continue');
      onSuccess();
      onClose();
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? 'Could not continue. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.scrim} onClick={onClose} aria-hidden="true">
      <div
        className={styles.modal}
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className={styles.header}>
          <h2 className={styles.title}>{title}</h2>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label="Close"
          >
            <Icon name="minus" size={16} />
          </button>
        </div>

        <p className={styles.subtitle}>{subtitle}</p>

        <form onSubmit={handleSubmit} className={styles.inputGroup}>
          <label className={styles.label} htmlFor="guest-name">
            Name
          </label>
          <input
            id="guest-name"
            type="text"
            className={styles.input}
            placeholder="Ali Ahmed"
            value={name}
            onChange={e => setName(e.target.value)}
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
            onChange={e => setPhone(e.target.value)}
            required
          />

          <button type="submit" className={styles.submitBtn} disabled={loading || !name.trim() || !phone.trim()}>
            {loading ? 'Continuing…' : 'Continue'}
          </button>
        </form>
      </div>
    </div>
  );
}
