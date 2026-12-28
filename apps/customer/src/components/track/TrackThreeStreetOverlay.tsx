import type { CSSProperties } from 'react';
import { Icon } from '@/components/Icon';

interface TrackThreeStreetOverlayProps {
  followRider: boolean;
  isTopView: boolean;
  onToggleFollow: () => void;
  onToggleTopView: () => void;
}

const iconBtnBase: CSSProperties = {
  width: 32,
  height: 32,
  borderRadius: '50%',
  border: '1px solid var(--border)',
  display: 'grid',
  placeItems: 'center',
  fontSize: 10,
  fontWeight: 800,
  cursor: 'pointer',
  boxShadow: 'var(--shadow-2)',
  padding: 0,
};

export function TrackThreeStreetOverlay({
  followRider,
  isTopView,
  onToggleFollow,
  onToggleTopView,
}: TrackThreeStreetOverlayProps) {
  return (
    <div style={{ position: 'absolute', right: 10, bottom: 10, zIndex: 5, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <button
        type="button"
        aria-label={followRider ? 'Show full route' : 'Follow rider'}
        title={followRider ? 'Show full route' : 'Follow rider'}
        aria-pressed={followRider}
        onClick={onToggleFollow}
        style={{
          ...iconBtnBase,
          background: followRider ? 'var(--action-bg)' : 'var(--bg-surface)',
          color: followRider ? 'var(--action-fg)' : 'var(--text)',
        }}
      >
        <Icon name="locate" size={15} />
      </button>

      <button
        type="button"
        aria-label={isTopView ? 'Switch to 3D tilt view' : 'Switch to 2D top view'}
        title={isTopView ? 'Switch to 3D tilt view' : 'Switch to 2D top view'}
        aria-pressed={isTopView}
        onClick={onToggleTopView}
        style={{
          ...iconBtnBase,
          background: 'var(--bg-surface)',
          color: 'var(--text)',
        }}
      >
        {isTopView ? '3D' : '2D'}
      </button>
    </div>
  );
}
