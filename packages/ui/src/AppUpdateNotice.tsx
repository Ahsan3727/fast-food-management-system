import type { ReactNode } from 'react';
import { Icon } from './Icon';

export interface AppUpdateScreenProps {
  currentVersion?: string;
  targetVersion?: string | null;
  updateUrl?: string | null;
  onUpdate?: (url: string) => void;
  title?: string;
  description?: string;
  footer?: ReactNode;
}

export function AppUpdateScreen({
  currentVersion,
  targetVersion,
  updateUrl,
  onUpdate,
  title = 'Update Required',
  description = 'A new version of the app is available with important updates. Please update to continue.',
  footer,
}: AppUpdateScreenProps) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '100vh',
        padding: 24,
        background: 'var(--bg)',
        color: 'var(--text)',
        textAlign: 'center',
      }}
    >
      <span
        style={{
          width: 64,
          height: 64,
          borderRadius: 18,
          background: 'var(--tint-bg)',
          color: 'var(--action-bg)',
          display: 'grid',
          placeItems: 'center',
          marginBottom: 16,
        }}
        aria-hidden="true"
      >
        <Icon name="arrow-up-right" size={30} />
      </span>
      <h1 style={{ fontSize: 22, fontWeight: 800, margin: '0 0 8px' }}>{title}</h1>
      <p style={{ fontSize: 14, color: 'var(--text-muted)', maxWidth: 320, margin: 0 }}>
        {description}
      </p>
      {(currentVersion || targetVersion) && (
        <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '10px 0 0', fontWeight: 600 }}>
          {currentVersion ? `Installed v${currentVersion}` : ''}
          {currentVersion && targetVersion ? ' -> ' : ''}
          {targetVersion ? `Latest v${targetVersion}` : ''}
        </p>
      )}
      {updateUrl && onUpdate && (
        <button
          type="button"
          onClick={() => onUpdate(updateUrl)}
          style={{
            marginTop: 18,
            padding: '12px 22px',
            borderRadius: 12,
            border: 'none',
            background: 'var(--action-bg)',
            color: 'var(--action-fg)',
            fontSize: 14,
            fontWeight: 800,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            cursor: 'pointer',
          }}
        >
          <Icon name="download" size={17} />
          <span>Update Now</span>
        </button>
      )}
      {footer}
    </div>
  );
}

export interface AppUpdateBannerProps {
  message: string;
  tone?: 'warn' | 'info';
  updateUrl?: string | null;
  onUpdate?: (url: string) => void;
  phone?: string;
  onDismiss?: () => void;
}

export function AppUpdateBanner({
  message,
  tone = 'warn',
  updateUrl,
  onUpdate,
  phone,
  onDismiss,
}: AppUpdateBannerProps) {
  const isInfo = tone === 'info';
  return (
    <div
      role="status"
      style={{
        background: isInfo ? 'var(--tint-bg)' : 'var(--warn-bg)',
        color: isInfo ? 'var(--action-bg)' : 'var(--warn)',
        padding: '8px 14px',
        fontSize: 12,
        fontWeight: 600,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        borderBottom: '1px solid var(--border)',
      }}
    >
      <span style={{ flex: 1, minWidth: 0 }}>{message}</span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
        {updateUrl && onUpdate && (
          <button
            type="button"
            onClick={() => onUpdate(updateUrl)}
            style={{
              background: 'none',
              border: 'none',
              padding: 0,
              color: 'inherit',
              fontSize: 12,
              fontWeight: 800,
              textDecoration: 'underline',
              cursor: 'pointer',
            }}
          >
            Update Now
          </button>
        )}
        {phone && (
          <a
            href={`tel:${phone}`}
            style={{ color: 'inherit', fontWeight: 800, textDecoration: 'underline' }}
          >
            Call Restaurant
          </a>
        )}
        {onDismiss && (
          <button
            type="button"
            aria-label="Dismiss update notice"
            onClick={onDismiss}
            style={{
              background: 'none',
              border: 'none',
              padding: 2,
              color: 'inherit',
              display: 'grid',
              placeItems: 'center',
              cursor: 'pointer',
            }}
          >
            <Icon name="x" size={14} />
          </button>
        )}
      </div>
    </div>
  );
}
