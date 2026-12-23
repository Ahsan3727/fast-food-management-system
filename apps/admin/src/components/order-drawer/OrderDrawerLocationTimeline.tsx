import { Icon } from '@/components/Icon';

interface OrderDrawerLocationAndTimelineProps {
  addressText: string;
  landmarkText?: string;
  mapQuery: string;
  statusHistory?: any[];
}

export function OrderDrawerLocationSection({
  addressText,
  landmarkText,
  mapQuery,
}: Omit<OrderDrawerLocationAndTimelineProps, 'statusHistory'>) {
  return (
    <div className="card" style={{ padding: 'var(--space-4)' }}>
      <div className="card-title" style={{ marginBottom: 8 }}>Delivery Location</div>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
        <Icon name="pin" size={18} style={{ color: 'var(--action-bg)', marginTop: 2 }} />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 13, color: 'var(--text)', lineHeight: 1.4 }}>{addressText}</div>
          {landmarkText && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              Landmark: {landmarkText}
            </div>
          )}
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 12,
              color: 'var(--link)',
              marginTop: 8,
              fontWeight: 600,
              textDecoration: 'none',
            }}
          >
            <span>Open in Google Maps</span>
            <Icon name="arrow-up-right" size={14} />
          </a>
        </div>
      </div>
    </div>
  );
}

export function OrderDrawerTimelineSection({ statusHistory }: { statusHistory?: any[] }) {
  if (!statusHistory || statusHistory.length === 0) return null;

  return (
    <div className="card" style={{ padding: 'var(--space-4)' }}>
      <div className="card-title" style={{ marginBottom: 12 }}>Status Timeline</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {statusHistory.map((h: any, i: number) => (
          <div key={i} style={{ display: 'flex', gap: 10, fontSize: 12 }}>
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--action-bg)', marginTop: 4, flexShrink: 0 }} />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, color: 'var(--text)' }}>{String(h.status).replace(/_/g, ' ')}</div>
              <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                {new Date(h.at || h.timestamp || h.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                {h.note && ` — "${h.note}"`}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
