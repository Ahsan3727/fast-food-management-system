import { Icon } from '@/components/Icon';
import type { SavedAddress } from '@/store/auth.store';

interface ProfileAddressesSectionProps {
  savedAddresses: SavedAddress[];
  sessionLevel: string;
  editingAddr: SavedAddress | null;
  addrLabel: string;
  addrLine: string;
  addrLandmark: string;
  onStartEdit: (addr: SavedAddress) => void;
  onCancelEdit: () => void;
  onChangeLabel: (v: string) => void;
  onChangeLine: (v: string) => void;
  onChangeLandmark: (v: string) => void;
  onSaveAddress: () => void;
  onDeleteAddress: (addrId: string) => void;
}

export function ProfileAddressesSection({
  savedAddresses,
  sessionLevel,
  editingAddr,
  addrLabel,
  addrLine,
  addrLandmark,
  onStartEdit,
  onCancelEdit,
  onChangeLabel,
  onChangeLine,
  onChangeLandmark,
  onSaveAddress,
  onDeleteAddress,
}: ProfileAddressesSectionProps) {
  if (savedAddresses.length === 0) return null;

  return (
    <div
      style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border)',
        borderRadius: 16,
        padding: 16,
        marginBottom: 16,
      }}
    >
      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 10 }}>
        Saved Addresses
      </div>
      <div style={{ display: 'grid', gap: 8 }}>
        {savedAddresses.map((addr) => {
          const addrId = addr.id || addr._id;
          return (
            <div
              key={addrId || addr.addressLine}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                padding: '8px 10px',
                borderRadius: 10,
                background: 'var(--bg-sunken)',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
                  {addr.label || 'Saved'} {addr.isDefault ? '· Default' : ''}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {addr.addressLine}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 4 }}>
                {sessionLevel === 'verified' && addrId && (
                  <button
                    type="button"
                    onClick={() => onStartEdit(addr)}
                    aria-label="Edit address"
                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 6 }}
                  >
                    Edit
                  </button>
                )}
                {addrId && (
                  <button
                    type="button"
                    onClick={() => onDeleteAddress(addrId)}
                    aria-label="Delete address"
                    style={{ background: 'none', border: 'none', color: 'var(--bad)', cursor: 'pointer', padding: 6 }}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {editingAddr && (
        <div style={{ marginTop: 12, display: 'grid', gap: 8, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
          <input
            type="text"
            className="input"
            placeholder="Label (Home, Work)"
            value={addrLabel}
            onChange={(e) => onChangeLabel(e.target.value)}
          />
          <input
            type="text"
            className="input"
            placeholder="Street Address"
            value={addrLine}
            onChange={(e) => onChangeLine(e.target.value)}
          />
          <input
            type="text"
            className="input"
            placeholder="Landmark (optional)"
            value={addrLandmark}
            onChange={(e) => onChangeLandmark(e.target.value)}
          />
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={onSaveAddress} style={{ padding: '8px 14px', borderRadius: 8, border: 'none', background: 'var(--action-bg)', color: 'var(--action-fg)', fontWeight: 700, cursor: 'pointer' }}>
              Save Address
            </button>
            <button type="button" onClick={onCancelEdit} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-sunken)', color: 'var(--text)', cursor: 'pointer' }}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
