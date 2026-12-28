import type { CSSProperties } from 'react';

export interface PinScreenPos {
  x: number;
  y: number;
  visible: boolean;
}

interface TrackThreeStreetOverlayProps {
  pins: {
    start: PinScreenPos;
    home: PinScreenPos;
    rider: PinScreenPos;
  };
  startLabel: string;
  hasRiderPos: boolean;
  distanceLabel: string;
  followRider: boolean;
  isTopView: boolean;
  onToggleFollow: () => void;
  onToggleTopView: () => void;
}

const camBtnBase: CSSProperties = {
  border: '1px solid var(--border)',
  borderRadius: 999,
  padding: '4px 10px',
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
  boxShadow: 'var(--shadow-1)',
};

export function TrackThreeStreetOverlay({
  pins,
  startLabel,
  hasRiderPos,
  distanceLabel,
  followRider,
  isTopView,
  onToggleFollow,
  onToggleTopView,
}: TrackThreeStreetOverlayProps) {
  const pinConfigs = [
    {
      key: 'start',
      pos: pins.start,
      text: startLabel,
      bg: 'var(--bg-surface)',
      fg: 'var(--info)',
      bd: '1px solid var(--info)',
      sh: 'var(--shadow-1)',
    },
    {
      key: 'home',
      pos: pins.home,
      text: 'Customer Home',
      bg: 'var(--success-bg)',
      fg: 'var(--success)',
      bd: '1px solid var(--success)',
      sh: 'var(--shadow-1)',
    },
    {
      key: 'rider',
      pos: pins.rider,
      text: hasRiderPos ? `Rider · ${distanceLabel}` : 'Rider Ready',
      bg: 'var(--action-bg)',
      fg: 'var(--action-fg)',
      bd: 'none',
      sh: 'var(--shadow-2)',
    },
  ] as const;

  return (
    <>
      {pinConfigs.map(
        (pin) =>
          pin.pos.visible && (
            <div
              key={pin.key}
              style={{
                position: 'absolute',
                left: `${pin.pos.x}%`,
                top: `${pin.pos.y}%`,
                transform: 'translate(-50%, -100%)',
                pointerEvents: 'none',
                background: pin.bg,
                color: pin.fg,
                border: pin.bd,
                padding: '2px 8px',
                borderRadius: 999,
                fontSize: 10,
                fontWeight: 800,
                whiteSpace: 'nowrap',
                boxShadow: pin.sh,
              }}
            >
              {pin.text}
            </div>
          ),
      )}

      <div
        style={{
          position: 'absolute',
          left: 8,
          bottom: 8,
          zIndex: 4,
          pointerEvents: 'none',
          background: 'var(--bg-surface)',
          color: 'var(--text-subtle)',
          border: '1px solid var(--border)',
          borderRadius: 999,
          padding: '2px 7px',
          fontSize: 9,
          fontWeight: 600,
          opacity: 0.86,
        }}
      >
        OpenStreetMap
      </div>

      <div style={{ position: 'absolute', right: 8, bottom: 8, zIndex: 5, display: 'flex', gap: 6 }}>
        <button
          type="button"
          aria-pressed={followRider}
          onClick={onToggleFollow}
          style={{
            ...camBtnBase,
            background: followRider ? 'var(--action-bg)' : 'var(--bg-surface)',
            color: followRider ? 'var(--action-fg)' : 'var(--text)',
          }}
        >
          {followRider ? 'Full Route' : 'Follow Rider'}
        </button>

        <button
          type="button"
          aria-pressed={isTopView}
          onClick={onToggleTopView}
          style={{
            ...camBtnBase,
            background: 'var(--bg-surface)',
            color: 'var(--text)',
          }}
        >
          {isTopView ? '3D Tilt' : 'Top View'}
        </button>
      </div>
    </>
  );
}
