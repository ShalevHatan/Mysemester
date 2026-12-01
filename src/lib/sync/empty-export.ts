import type { Json } from '@/lib/supabase/database.types';

/**
 * The latest successful sync read an export with no items (`seen` is 0). Such an
 * export flags every future item as missing, so the sources card says so.
 */
export function isEmptyExport(counts: Json | null | undefined): boolean {
  if (!counts || typeof counts !== 'object' || Array.isArray(counts)) return false;
  return counts.seen === 0;
}
