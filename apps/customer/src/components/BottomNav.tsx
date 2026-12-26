import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon, IconName } from '@/components/Icon';
import { useHasActiveOrders } from '@/hooks/useActiveOrders';
import styles from './BottomNav.module.css';

export interface NavProps {
  active: 'home' | 'menu' | 'orders' | 'profile';
}
type Props = NavProps;

export interface NavItem {
  key: Props['active'];
  label: string;
  icon: IconName;
  path: string;
}

export const NAV_ITEMS: NavItem[] = [
  { key: 'home',    label: 'Home',    icon: 'home',     path: '/' },
  { key: 'menu',    label: 'Menu',    icon: 'utensils', path: '/menu' },
  { key: 'orders',  label: 'Orders',  icon: 'receipt',  path: '/orders' },
  { key: 'profile', label: 'Profile', icon: 'user',     path: '/profile' },
];

export { useHasActiveOrders };

export default function BottomNav({ active }: Props) {
  const navigate = useNavigate();
  const hasActiveOrders = useHasActiveOrders();
  const activeBtnRef = useRef<HTMLButtonElement>(null);
  const activeIconRef = useRef<HTMLDivElement>(null);
  const prevActiveRef = useRef<string>(active);

  useEffect(() => {
    if (prevActiveRef.current === active) return;
    prevActiveRef.current = active;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const btn = activeBtnRef.current;
    const ico = activeIconRef.current;
    if (btn && typeof btn.animate === 'function' && btn.offsetWidth > 0) {
      btn.animate(
        [{ width: '44px' }, { width: `${btn.offsetWidth}px` }],
        { duration: 300, easing: 'cubic-bezier(0.22, 1.35, 0.36, 1)' },
      );
    }
    if (ico && typeof ico.animate === 'function') {
      ico.animate(
        [
          { transform: 'scale(0.6) rotate(-22deg)' },
          { transform: 'scale(1.1) rotate(4deg)' },
          { transform: 'scale(1) rotate(0deg)' },
        ],
        { duration: 340, easing: 'cubic-bezier(0.22, 1.35, 0.36, 1)' },
      );
    }
  }, [active]);

  return (
    <div className={styles.wrap}>
      <nav aria-label="Main navigation" className={styles.nav}>
        {NAV_ITEMS.map((item) => {
          const isCurrent = active === item.key;
          return (
            <button
              key={item.key}
              ref={isCurrent ? activeBtnRef : undefined}
              type="button"
              onClick={() => navigate(item.path)}
              aria-current={isCurrent ? 'page' : undefined}
              aria-label={item.label}
              className={`${styles.item} ${isCurrent ? styles.itemActive : ''}`}
            >
              <div ref={isCurrent ? activeIconRef : undefined} className={styles.iconWrap}>
                <Icon
                  name={item.icon}
                  size={19}
                  style={{ color: 'currentColor' }}
                />
                {item.key === 'orders' && hasActiveOrders && (
                  <span className={`ff-pulse ${styles.dot}`} aria-hidden="true" />
                )}
              </div>

              <span className={styles.label}>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
