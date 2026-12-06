import { jerusalemDay } from './jerusalem-day';

export type TermLike = { label: string; starts_on: string; ends_on: string };

/** The label of the term that contains today (in Jerusalem), or null between terms. */
export function currentTermLabel(terms: TermLike[], now: number): string | null {
  const today = jerusalemDay(new Date(now));
  return terms.find((t) => t.starts_on <= today && today <= t.ends_on)?.label ?? null;
}
