/**
 * Formatting helpers for dates, due-date status, initials (grapheme-safe), and pluralization.
 */

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return 'Not recorded';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Invalid date';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Not recorded';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Invalid date';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/** Return concise relative due timing and severity without negative jargon. */
export function getDueMeta(iso: string): { label: string; isOverdue: boolean; isSoon: boolean } {
  const diffMs = new Date(iso).getTime() - Date.now();
  const hours = Math.round(diffMs / 3_600_000);
  const days = Math.ceil(diffMs / 86_400_000);

  if (diffMs < 0) {
    const overdueDays = Math.max(1, Math.abs(Math.floor(diffMs / 86_400_000)));
    return {
      label: overdueDays === 1 ? 'Due yesterday' : `${overdueDays} days overdue`,
      isOverdue: true,
      isSoon: false,
    };
  }
  if (hours <= 24) {
    return {
      label: hours <= 1 ? 'Due within 1 hour' : `Due in ${hours} hours`,
      isOverdue: false,
      isSoon: true,
    };
  }
  if (days <= 3) {
    return { label: `Due in ${days} days`, isOverdue: false, isSoon: true };
  }
  return { label: `Due ${formatDate(iso)}`, isOverdue: false, isSoon: false };
}

/** Compute clean two-letter initials handling titles, suffixes, single-letter names, and Unicode. */
export function getInitials(fullName: string): string {
  const cleaned = fullName
    .replace(/\b(dr|prof|mr|mrs|ms|jr|sr|ii|iii)\.?/gi, '')
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';

  const firstGrapheme = (value: string) => {
    if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
      const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
      const first = seg.segment(value)[Symbol.iterator]().next();
      return first.value?.segment ?? value.charAt(0);
    }
    return value.charAt(0);
  };

  if (parts.length === 1) return firstGrapheme(parts[0]!).toUpperCase();
  return `${firstGrapheme(parts[0]!)}${firstGrapheme(parts[parts.length - 1]!)}`.toUpperCase();
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return count === 1 ? `${count} ${singular}` : `${count} ${plural ?? `${singular}s`}`;
}

export function toDatetimeLocalValue(iso?: string): string {
  const date = iso ? new Date(iso) : new Date(Date.now() + 7 * 86_400_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
