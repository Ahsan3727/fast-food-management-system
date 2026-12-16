export type ThemeChoice = 'system' | 'light' | 'dark';

const LEGACY_KEYS: Record<string, string[]> = {
  'ff-customer-theme': [],
  'ff-admin-theme': ['ember_theme'],
  'ff-rider-theme': ['ember_rider_theme'],
};

export function readThemeChoice(storageKey: string, fallback: ThemeChoice = 'system'): ThemeChoice {
  if (typeof window === 'undefined') return fallback;
  const keys = [storageKey, ...(LEGACY_KEYS[storageKey] ?? [])];
  for (const key of keys) {
    const saved = window.localStorage.getItem(key);
    if (saved === 'system' || saved === 'light' || saved === 'dark') return saved;
  }
  return fallback;
}

export function resolveThemeChoice(choice: ThemeChoice): 'light' | 'dark' {
  if (choice === 'light' || choice === 'dark') return choice;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark';
  return 'light';
}

export function applyThemeChoice(choice: ThemeChoice): 'light' | 'dark' {
  const resolved = resolveThemeChoice(choice);
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', resolved);
    document.documentElement.style.colorScheme = resolved;
  }
  return resolved;
}

export function persistThemeChoice(storageKey: string, choice: ThemeChoice): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(storageKey, choice);
}
export const toastStyle = {
  background: 'var(--toast-bg)',
  color: 'var(--toast-fg)',
  borderRadius: 'var(--r-md, 12px)',
  fontFamily: 'var(--font, Inter, sans-serif)',
  fontSize: '14px',
  boxShadow: 'var(--shadow-2)',
} as const;

