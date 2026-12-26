import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon, IconName } from './Icon';
import styles from './RiderBottomNav.module.css';

interface Props {
  active: 'jobs' | 'earnings' | 'profile';
  hasActiveJob?: boolean;
}

interface TabItem {
  key: Props['active'];
  label: string;
  icon: IconName;
  path: string;
}

const TABS: TabItem[] = [
  { key: 'jobs', label: 'Jobs', icon: 'bike', path: '/' },
  { key: 'earnings', label: 'Salary', icon: 'cash', path: '/earnings' },
  { key: 'profile', label: 'Profile', icon: 'user', path: '/profile' },
];

export default function RiderBottomNav({ active, hasActiveJob }: Props) {
  const navigate = useNavigate();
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
          { transform: 'scale(0.6) rotate(-20deg)' },
          { transform: 'scale(1.1) rotate(4deg)' },
          { transform: 'scale(1) rotate(0deg)' },
        ],
        { duration: 320, easing: 'cubic-bezier(0.22, 1.35, 0.36, 1)' },
      );
    }
  }, [active]);

  return (
    <div className={styles.wrap}>
      <nav aria-label="Rider navigation" className={styles.nav}>
        {TABS.map((tab) => {
          const isCurrent = active === tab.key;
          return (
            <button
              key={tab.key}
              ref={isCurrent ? activeBtnRef : undefined}
              type="button"
              onClick={() => navigate(tab.path)}
              aria-current={isCurrent ? 'page' : undefined}
              aria-label={tab.label}
              className={`${styles.item} ${isCurrent ? styles.itemActive : ''}`}
            >
              <div ref={isCurrent ? activeIconRef : undefined} className={styles.iconWrap}>
                <Icon
                  name={tab.icon}
                  size={20}
                  style={{ color: 'currentColor' }}
                />
                {tab.key === 'jobs' && hasActiveJob && (
                  <span className={`ff-pulse ${styles.dot}`} aria-hidden="true" />
                )}
              </div>

              <span className={styles.label}>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
