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

  return (
    <div className={styles.wrap}>
      <nav aria-label="Main navigation" className={styles.nav}>
        {NAV_ITEMS.map((item) => {
          const isCurrent = active === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => navigate(item.path)}
              aria-current={isCurrent ? 'page' : undefined}
              aria-label={item.label}
              className={`${styles.item} ${isCurrent ? styles.itemActive : ''}`}
            >
              <div className={styles.iconWrap}>
                <Icon
                  name={item.icon}
                  size={19}
                  style={{ color: isCurrent ? 'var(--action-bg)' : 'var(--text-muted)' }}
                />
                {item.key === 'orders' && hasActiveOrders && (
                  <span className={`ff-pulse ${styles.dot}`} aria-hidden="true" />
                )}
              </div>

              <span style={{ fontSize: 11.5, lineHeight: 1 }}>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
