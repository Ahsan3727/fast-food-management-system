/**
 * Normalize Pakistani mobile numbers to canonical E.164 (+923XXXXXXXXX).
 * Preserves valid non-PK international numbers cleanly.
 */
export function normalizePakistaniPhone(raw: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';

  // Strip spaces, dashes, parentheses
  const compact = trimmed.replace(/[\s\-().]/g, '');

  // Already +923xxxxxxxxx
  if (/^\+923\d{9}$/.test(compact)) return compact;
  // 00923xxxxxxxxx
  if (/^00923\d{9}$/.test(compact)) return `+${compact.slice(2)}`;
  // 923xxxxxxxxx
  if (/^923\d{9}$/.test(compact)) return `+${compact}`;
  // 03xxxxxxxxx (11 digits)
  if (/^03\d{9}$/.test(compact)) return `+92${compact.slice(1)}`;
  // 3xxxxxxxxx (10 digits)
  if (/^3\d{9}$/.test(compact)) return `+92${compact}`;

  return compact;
}

/**
 * Candidate strings to match legacy un-normalized DB records (e.g. 03001234567 vs +923001234567).
 */
export function phoneLookupCandidates(raw: string): string[] {
  const trimmed = (raw ?? '').trim();
  const normalized = normalizePakistaniPhone(trimmed);
  const out = new Set<string>();
  if (normalized) out.add(normalized);
  if (trimmed) out.add(trimmed);
  if (/^\+923\d{9}$/.test(normalized)) {
    out.add(`0${normalized.slice(3)}`);
    out.add(normalized.slice(1));
  }
  return [...out];
}

export function isValidCanonicalPakistaniPhone(phone: string): boolean {
  return /^\+923\d{9}$/.test((phone ?? '').trim());
}

export function isValidPakistaniPhoneInput(raw: string): boolean {
  return isValidCanonicalPakistaniPhone(normalizePakistaniPhone(raw));
}

export function maskPhone(phone?: string | null): string {
  const clean = (phone ?? '').trim();
  if (clean.length <= 6) return '***';
  return `${clean.slice(0, 6)}****${clean.slice(-3)}`;
}
