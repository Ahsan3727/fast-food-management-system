interface ProfileUserCardProps {
  initial: string;
  currentName: string;
  currentPhone: string;
  isEditing: boolean;
  isAuthenticated: boolean;
  nameInput: string;
  onChangeName: (v: string) => void;
  onToggleEdit: () => void;
  onSaveProfile: () => void;
  onOpenPhoneModal: () => void;
}

export function ProfileUserCard({
  initial,
  currentName,
  currentPhone,
  isEditing,
  isAuthenticated,
  nameInput,
  onChangeName,
  onToggleEdit,
  onSaveProfile,
  onOpenPhoneModal,
}: ProfileUserCardProps) {
  return (
    <>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          padding: 16,
          borderRadius: 16,
          background: 'var(--bg-surface)',
          border: '1px solid var(--border)',
          marginBottom: 16,
        }}
      >
        <div
          style={{
            width: 56,
            height: 56,
            borderRadius: '50%',
            background: 'var(--bg-sunken)',
            color: 'var(--action-bg)',
            border: '2px solid var(--border)',
            display: 'grid',
            placeItems: 'center',
            fontWeight: 800,
            fontSize: 22,
            flexShrink: 0,
          }}
        >
          {initial}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0, color: 'var(--text)' }}>
            {currentName}
          </h2>
          <p style={{ fontSize: 13, color: 'var(--text-subtle)', margin: '2px 0 0' }}>
            {currentPhone}
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleEdit}
          style={{
            padding: '6px 12px',
            borderRadius: 8,
            border: '1px solid var(--border)',
            background: 'var(--bg-sunken)',
            color: 'var(--text)',
            fontSize: 12,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          {isEditing ? 'Cancel' : 'Edit'}
        </button>
      </div>

      {isEditing && (
        <div
          style={{
            padding: 16,
            borderRadius: 16,
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            marginBottom: 16,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <h3 style={{ fontSize: 14, fontWeight: 700, margin: 0, color: 'var(--text)' }}>
            Update Profile
          </h3>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 4 }}>
              Your Name
            </label>
            <input
              type="text"
              value={nameInput}
              onChange={(e) => onChangeName(e.target.value)}
              placeholder="Full Name"
              style={{
                width: '100%',
                height: 44,
                padding: '0 12px',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--bg)',
                color: 'var(--text)',
                fontSize: 16,
              }}
            />
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={onSaveProfile}
              style={{
                padding: '10px 18px',
                borderRadius: 8,
                background: 'var(--action-bg)',
                color: 'var(--action-fg)',
                border: 'none',
                fontWeight: 600,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              Save Name
            </button>
            <button
              type="button"
              onClick={onOpenPhoneModal}
              style={{
                padding: '10px 14px',
                borderRadius: 8,
                background: 'var(--bg-sunken)',
                color: 'var(--text)',
                border: '1px solid var(--border)',
                fontWeight: 600,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              {isAuthenticated ? 'Switch Phone' : 'Sign In with Phone'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
