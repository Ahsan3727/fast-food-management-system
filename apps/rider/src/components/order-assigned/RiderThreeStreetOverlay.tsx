import type { CSSProperties } from 'react';

export interface PinScreenPos {
  x: number;
  y: number;
  visible: boolean;
}

interface RiderThreeStreetOverlayProps {
  pins: {
    start: PinScreenPos;
    end: PinScreenPos;
    rider: PinScreenPos;
  };
  startLabel: string;
  endLabel: string;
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
  padding: '4px 9px',
  fontSize: 10,
  fontWeight: 700,
  cursor: 'pointer',
  boxShadow: 'var(--shadow-1)',
};

export function RiderThreeStreetOverlay({
  pins,
  startLabel,
  endLabel,
  hasRiderPos,
  distanceLabel,
  followRider,
  isTopView,
  onToggleFollow,
  onToggleTopView,
}: RiderThreeStreetOverlayProps) {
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
      key: 'end',
      pos: pins.end,
      text: endLabel,
      bg: 'var(--success-bg)',
      fg: 'var(--success)',
      bd: '1px solid var(--success)',
      sh: 'var(--shadow-1)',
    },
    {
      key: 'rider',
      pos: pins.rider,
      text: hasRiderPos ? `You · ${distanceLabel}` : 'You · GPS Ready',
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

      <div style={{ position: 'absolute', left: 10, bottom: 10, zIndex: 5, display: 'flex', alignItems: 'center', gap: 5 }}>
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
          {followRider ? 'Full Route' : 'Follow Me'}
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
