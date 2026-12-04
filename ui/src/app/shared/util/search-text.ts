import {formatDate} from '@angular/common';

/**
 * The text a table search matches for a record, as the old UI's tables did
 * (they searched the record's whole JSON): every value in it, nested ones
 * included, joined by spaces. Keys are left out, so "lot" does not match
 * every row through `lotNumber`. `extra` adds what the row shows but the
 * record does not hold (a code's label, a formatted date).
 */
export function recordSearchText(record: unknown, ...extra: (string | null | undefined)[]): string {
  const values: string[] = [];
  const seen = new Set<object>();
  const walk = (value: unknown): void => {
    if (value === null || value === undefined) return;
    if (typeof value === 'string') {
      if (value.trim()) values.push(value.trim());
    } else if (typeof value === 'number' || typeof value === 'bigint') {
      values.push(String(value));
    } else if (value instanceof Date) {
      if (!isNaN(value.getTime())) values.push(value.toISOString());
    } else if (typeof value === 'object' && !seen.has(value)) {
      seen.add(value);
      for (const item of Array.isArray(value) ? value : Object.values(value)) walk(item);
    }
  };
  walk(record);
  return [...values, ...extra.filter((e): e is string => !!e)].join(' ');
}

/**
 * A date as a table shows it (`format`, e.g. 'mediumDate') and as ISO
 * (2026-08-09), for recordSearchText's extras.
 */
export function dateSearchText(date: Date | null | undefined, format: string, locale: string): string | undefined {
  return date ? `${formatDate(date, format, locale)} ${formatDate(date, 'yyyy-MM-dd', locale)}` : undefined;
}
