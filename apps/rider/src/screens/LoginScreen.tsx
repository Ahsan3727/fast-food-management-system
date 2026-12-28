import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { Icon } from '@/components/Icon';
import { useRiderAuthStore } from '@/store/auth.store';
import styles from './LoginScreen.module.css';

export default function LoginScreen() {
  const navigate = useNavigate();
  const { setTokens, setRider } = useRiderAuthStore();
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<'login' | 'forgot' | 'reset'>('login');
  const [resetId, setResetId] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const { register, handleSubmit, formState: { errors } } = useForm<{ identifier: string; password: string }>();

  const onSubmit = async (values: { identifier: string; password: string }) => {
    setLoading(true);
    try {
      const { data } = await api.post('/auth/login', values);
      let user = data.user;
      if (!user) {
        const me = await api.get('/users/me', {
          headers: { Authorization: `Bearer ${data.accessToken}` },
        });
        user = me.data.user;
      }
      if (!user || user.role !== 'rider') {
        toast.error('Not a rider account');
        return;
      }
      setTokens(data.accessToken, data.refreshToken);
      setRider(user);
      navigate('/', { replace: true });
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api.post('/auth/forgot-password', { identifier: resetId.trim() });
      toast.success('If your account exists, ask your admin/SMS for the reset code.');
      setMode('reset');
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? 'Could not submit reset request');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api.post('/auth/reset-password', {
        identifier: resetId.trim(),
        token: resetToken.trim(),
        newPassword,
      });
      toast.success('Password updated! Please sign in.');
      setResetToken('');
      setNewPassword('');
      setMode('login');
    } catch (err: any) {
      toast.error(err?.response?.data?.message ?? 'Invalid or expired reset code');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.hero}>
        <span
          className={styles.logo}
          style={{
            display: 'inline-grid',
            placeItems: 'center',
            width: 60,
            height: 60,
            borderRadius: 16,
            background: 'var(--action-bg)',
            color: 'var(--action-fg)',
            margin: '0 auto 10px',
          }}
        >
          <Icon name="bike" size={30} />
        </span>
        <h1>Rider Portal</h1>
        <p>FastFood Delivery Partner</p>
      </div>

      <div className={styles.card}>
        {mode === 'login' ? (
          <form onSubmit={handleSubmit(onSubmit)} className={styles.form}>
            <div>
              <label className={styles.label}>Phone or Email</label>
              <input className="input" placeholder="+923001234567" {...register('identifier', { required: true })} />
              {errors.identifier && <p className={styles.error}>Required</p>}
            </div>
            <div>
              <label className={styles.label}>Password</label>
              <input type="password" className="input" placeholder="••••••••" {...register('password', { required: true })} />
            </div>
            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? 'Signing in…' : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => setMode('forgot')}
              style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 13, cursor: 'pointer', padding: '4px 0' }}
            >
              Forgot password?
            </button>
          </form>
        ) : mode === 'forgot' ? (
          <form onSubmit={handleForgot} className={styles.form}>
            <div>
              <label className={styles.label}>Phone or Email</label>
              <input className="input" placeholder="+923001234567" value={resetId} onChange={(e) => setResetId(e.target.value)} required />
            </div>
            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? 'Sending…' : 'Request Reset Code'}
            </button>
            <button
              type="button"
              onClick={() => setMode('login')}
              style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 13, cursor: 'pointer', padding: '4px 0' }}
            >
              Back to Sign In
            </button>
          </form>
        ) : (
          <form onSubmit={handleReset} className={styles.form}>
            <div>
              <label className={styles.label}>Phone or Email</label>
              <input className="input" value={resetId} onChange={(e) => setResetId(e.target.value)} required />
            </div>
            <div>
              <label className={styles.label}>Reset Code</label>
              <input className="input" placeholder="Paste reset code" value={resetToken} onChange={(e) => setResetToken(e.target.value)} required />
            </div>
            <div>
              <label className={styles.label}>New Password (min 8 chars)</label>
              <input type="password" className="input" minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
            </div>
            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? 'Resetting…' : 'Update Password'}
            </button>
            <button
              type="button"
              onClick={() => setMode('login')}
              style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 13, cursor: 'pointer', padding: '4px 0' }}
            >
              Back to Sign In
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
