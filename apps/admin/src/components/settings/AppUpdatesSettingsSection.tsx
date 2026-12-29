export interface AppUpdatesFormState {
  minVersion: string;
  riderMinVersion: string;
  customerLatestVersion: string;
  customerUpdateUrl: string;
  riderLatestVersion: string;
  riderUpdateUrl: string;
  customerOtaVersion: string;
  customerOtaUrl: string;
  customerOtaChecksum: string;
  riderOtaVersion: string;
  riderOtaUrl: string;
  riderOtaChecksum: string;
}

export const INITIAL_APP_UPDATES: AppUpdatesFormState = {
  minVersion: '1.0.0',
  riderMinVersion: '1.0.0',
  customerLatestVersion: '1.0.0',
  customerUpdateUrl: '',
  riderLatestVersion: '1.0.0',
  riderUpdateUrl: '',
  customerOtaVersion: '',
  customerOtaUrl: '',
  customerOtaChecksum: '',
  riderOtaVersion: '',
  riderOtaUrl: '',
  riderOtaChecksum: '',
};

export function extractAppUpdatesFromConfig(config: Record<string, unknown>): AppUpdatesFormState {
  return {
    minVersion: String(config.minVersion || '1.0.0'),
    riderMinVersion: String(config.riderMinVersion || '1.0.0'),
    customerLatestVersion: String(config.customerLatestVersion || config.minVersion || '1.0.0'),
    customerUpdateUrl: String(config.customerUpdateUrl || ''),
    riderLatestVersion: String(config.riderLatestVersion || config.riderMinVersion || '1.0.0'),
    riderUpdateUrl: String(config.riderUpdateUrl || ''),
    customerOtaVersion: String(config.customerOtaVersion || ''),
    customerOtaUrl: String(config.customerOtaUrl || ''),
    customerOtaChecksum: String(config.customerOtaChecksum || ''),
    riderOtaVersion: String(config.riderOtaVersion || ''),
    riderOtaUrl: String(config.riderOtaUrl || ''),
    riderOtaChecksum: String(config.riderOtaChecksum || ''),
  };
}

const UPDATE_GROUPS: Array<{
  heading: string;
  fields: Array<{
    key: keyof AppUpdatesFormState;
    label: string;
    placeholder: string;
  }>;
}> = [
  {
    heading: 'Customer APK & Store Release',
    fields: [
      { key: 'minVersion', label: 'Min Customer App Version', placeholder: '1.0.0' },
      { key: 'customerLatestVersion', label: 'Latest Customer Version', placeholder: '1.0.0' },
      {
        key: 'customerUpdateUrl',
        label: 'Customer APK / Store URL (https://)',
        placeholder: 'https://github.com/.../fastfood-customer-v1.0.1.apk',
      },
      { key: 'customerOtaVersion', label: 'Customer OTA JS Version', placeholder: '1.0.1' },
      {
        key: 'customerOtaUrl',
        label: 'Customer OTA Bundle Zip URL (https://)',
        placeholder: 'https://github.com/.../ota-customer-v1.0.1.zip',
      },
      {
        key: 'customerOtaChecksum',
        label: 'Customer OTA SHA-256 Checksum',
        placeholder: '64-char sha256 hex (optional)',
      },
    ],
  },
  {
    heading: 'Rider APK & Store Release',
    fields: [
      { key: 'riderMinVersion', label: 'Min Rider App Version', placeholder: '1.0.0' },
      { key: 'riderLatestVersion', label: 'Latest Rider Version', placeholder: '1.0.0' },
      {
        key: 'riderUpdateUrl',
        label: 'Rider APK / Store URL (https://)',
        placeholder: 'https://github.com/.../fastfood-rider-v1.0.1.apk',
      },
      { key: 'riderOtaVersion', label: 'Rider OTA JS Version', placeholder: '1.0.1' },
      {
        key: 'riderOtaUrl',
        label: 'Rider OTA Bundle Zip URL (https://)',
        placeholder: 'https://github.com/.../ota-rider-v1.0.1.zip',
      },
      {
        key: 'riderOtaChecksum',
        label: 'Rider OTA SHA-256 Checksum',
        placeholder: '64-char sha256 hex (optional)',
      },
    ],
  },
];

export function AppUpdatesSettingsSection({
  value,
  onChange,
}: {
  value: AppUpdatesFormState;
  onChange: (next: AppUpdatesFormState) => void;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
      <div>
        <h3 style={{ fontSize: 15, fontWeight: 800, margin: 0 }}>Mobile App &amp; OTA Updates</h3>
        <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '2px 0 0' }}>
          OTA zips update web screens silently on next launch. Min Version blocks outdated APKs until updated via the HTTPS release link.
        </p>
      </div>
      {UPDATE_GROUPS.map((group) => (
        <div
          key={group.heading}
          style={{
            padding: 12,
            borderRadius: 'var(--r-md)',
            border: '1px solid var(--border)',
            background: 'var(--bg-sunken)',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text-muted)' }}>
            {group.heading}
          </span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 'var(--space-3)' }}>
            {group.fields.map((f) => (
              <div key={f.key} className="input-group">
                <label className="label" htmlFor={`app-update-${f.key}`}>{f.label}</label>
                <input
                  id={`app-update-${f.key}`}
                  className="input"
                  value={value[f.key]}
                  placeholder={f.placeholder}
                  onChange={(e) => onChange({ ...value, [f.key]: e.target.value })}
                />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
