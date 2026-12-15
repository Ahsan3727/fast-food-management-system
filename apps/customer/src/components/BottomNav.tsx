import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Icon, IconName } from '@/components/Icon';
import { QK } from '@/api/queryKeys';
import { STATUS_META, OrderStatus } from '@fastfood/shared-types';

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

/** Dot on "Orders" while an order is in progress. Reads the cache only: no extra request. */
export function useHasActiveOrders(): boolean {
  const qc = useQueryClient();
  // Read from existing cache — no independent fetch (WP4: eliminates duplicate polling)
  const myOrders: any[] = qc.getQueryData(QK.myOrders) ?? [];
  return myOrders.some((o) => STATUS_META[o.status as OrderStatus]?.isActive);
}

export default function BottomNav({ active }: Props) {
  const navigate = useNavigate();
  const hasActiveOrders = useHasActiveOrders();

  return (
    <nav
      aria-label="Main navigation"
      style={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        // 56px of buttons PLUS the safe-area inset (it used to be 56 in total, which
        // squeezed the buttons on phones with a home indicator)
        height: 'calc(var(--nav-h, 56px) + env(safe-area-inset-bottom, 0px))',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        display: 'grid',
        gridTemplateColumns: 'repeat(4, 1fr)',
        background: 'var(--bg-surface)',
        borderTop: '1px solid var(--border)',
        zIndex: 'var(--z-nav)',
        boxShadow: 'var(--shadow-nav)',
      }}
    >
      {NAV_ITEMS.map((item) => {
        const isCurrent = active === item.key;
        return (
          <button
            key={item.key}
            onClick={() => navigate(item.path)}
            aria-current={isCurrent ? 'page' : undefined}
            aria-label={item.label}
            style={{
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 3,
              height: '100%',
              background: 'none',
              border: 'none',
              fontSize: 12,
              fontWeight: isCurrent ? 700 : 500,
              color: isCurrent ? 'var(--action-bg)' : 'var(--text-muted)',
              cursor: 'pointer',
              padding: 0,
              transition: 'color var(--dur-fast)',
            }}
          >
            {/* Active indicator bar */}
            {isCurrent && (
              <span
                style={{
                  position: 'absolute',
                  top: 0,
                  left: '25%',
                  right: '25%',
                  height: 3,
                  borderRadius: '0 0 3px 3px',
                  background: 'var(--action-bg)',
                }}
              />
            )}

            <div style={{ position: 'relative' }}>
              <Icon
                name={item.icon}
                size={20}
                style={{ color: isCurrent ? 'var(--action-bg)' : 'var(--text-muted)' }}
              />
              {/* Active orders dot */}
              {item.key === 'orders' && hasActiveOrders && (
                <span
                  style={{
                    position: 'absolute',
                    top: -2,
                    right: -4,
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    background: 'var(--action-bg)',
                  }}
                  aria-hidden="true"
                />
              )}
            </div>

            <span style={{ fontSize: 12, lineHeight: 1 }}>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
