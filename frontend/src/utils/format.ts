import i18n from '@/i18n';

function locale() {
  return i18n.language === 'en' ? 'en-GB' : 'ar-JO';
}

export function formatNumber(value: number | string) {
  const number = typeof value === 'string' ? Number(value) : value;
  return new Intl.NumberFormat(locale()).format(Number.isFinite(number) ? number : 0);
}

export function formatDate(value: string | Date, options?: Intl.DateTimeFormatOptions) {
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat(locale(), options ?? {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function formatClockTime(value: Date = new Date()) {
  return new Intl.DateTimeFormat(locale(), {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(value);
}

export function formatUtcOffset(value: Date = new Date()) {
  const offsetMinutes = -value.getTimezoneOffset();
  const sign = offsetMinutes < 0 ? '-' : '+';
  const absMinutes = Math.abs(offsetMinutes);
  const hours = Math.floor(absMinutes / 60);
  const minutes = absMinutes % 60;
  return minutes === 0
    ? `UTC${sign}${hours}`
    : `UTC${sign}${hours}:${String(minutes).padStart(2, '0')}`;
}

export function formatClockDate(value: Date = new Date()) {
  return new Intl.DateTimeFormat(locale(), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(value);
}

export function tonsLabel(value: number | string, unit = 't') {
  return `${formatNumber(value)} ${unit}`;
}
