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

  return (
    <div className={styles.wrap}>
      <nav aria-label="Rider navigation" className={styles.nav}>
        {TABS.map((tab) => {
          const isCurrent = active === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => navigate(tab.path)}
              aria-current={isCurrent ? 'page' : undefined}
              className={`${styles.item} ${isCurrent ? styles.itemActive : ''}`}
            >
              <div className={styles.iconWrap}>
                <Icon
                  name={tab.icon}
                  size={20}
                  style={{ color: isCurrent ? 'var(--action-bg)' : 'var(--text-subtle)' }}
                />
                {tab.key === 'jobs' && hasActiveJob && (
                  <span className={`ff-pulse ${styles.dot}`} aria-hidden="true" />
                )}
              </div>

              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
