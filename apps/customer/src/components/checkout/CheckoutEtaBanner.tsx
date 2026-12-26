import { Icon } from '@/components/Icon';

export function CheckoutEtaBanner({ minutes }: { minutes: number }) {
  return (
    <div
      className="ff-row"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        padding: '12px 14px',
        borderRadius: 14,
        background: 'var(--tone-0-bg)',
        border: '1px solid var(--border)',
        marginBottom: 16,
      }}
    >
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
        <Icon name="clock" size={16} style={{ color: 'var(--action-bg)' }} />
        Fresh &amp; hot to your doorstep
      </span>
      <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--action-bg)' }}>
        ~{minutes} min
      </span>
    </div>
  );
}
