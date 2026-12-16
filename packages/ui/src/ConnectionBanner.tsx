import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

interface Props {
  offlineMessage?: string;
  onlineMessage?: string;
}

export function ConnectionBanner({
  offlineMessage = "You're offline. Showing your last saved data.",
  onlineMessage = 'Back online',
}: Props) {
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [showBackOnline, setShowBackOnline] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setShowBackOnline(true);
      clearTimeout(hideTimer.current);
      hideTimer.current = setTimeout(() => setShowBackOnline(false), 2200);
    };
    const handleOffline = () => {
      clearTimeout(hideTimer.current);
      setIsOnline(false);
      setShowBackOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      clearTimeout(hideTimer.current);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline && !showBackOnline) return null;
  const isSuccess = isOnline && showBackOnline;

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        width: '100%',
        padding: '10px 16px',
        background: isSuccess ? 'var(--success)' : 'var(--danger-solid, var(--danger))',
        color: isSuccess ? 'var(--on-success)' : 'var(--on-danger)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        fontSize: 13,
        fontWeight: 700,
        zIndex: 50,
        boxShadow: 'var(--shadow-2)',
      }}
    >
      <Icon name={isSuccess ? 'check' : 'ban'} size={16} />
      <span>{isSuccess ? onlineMessage : offlineMessage}</span>
    </div>
  );
}