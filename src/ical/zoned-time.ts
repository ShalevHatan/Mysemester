/** A wall-clock date and time with no zone. `mo` is 1 to 12. */
export type LocalDateTime = { y: number; mo: number; d: number; h: number; mi: number; s: number }

const formatters = new Map<string, Intl.DateTimeFormat>()

/** One formatter per zone, made once and kept. */
function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    })
    formatters.set(timeZone, f)
  }
  return f
}

/** The wall-clock time in `timeZone` at instant `utcMs`, expressed as ms as if it were UTC. */
function wallClockMs(utcMs: number, timeZone: string): number {
  const p: Record<string, number> = {}
  for (const part of formatter(timeZone).formatToParts(new Date(utcMs))) {
    if (part.type !== 'literal') p[part.type] = Number(part.value)
  }
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
}

/** How far the zone's clock is ahead of UTC at that instant, in ms. */
function offsetMs(utcMs: number, timeZone: string): number {
  return wallClockMs(utcMs, timeZone) - Math.floor(utcMs / 1000) * 1000
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Convert a wall-clock time in `timeZone` to a UTC instant.
 * Ambiguous times (DST end) resolve to the first occurrence; nonexistent times
 * (DST start) are shifted forward by the length of the gap.
 */
export function zonedLocalToUtc(local: LocalDateTime, timeZone: 'Asia/Jerusalem'): Date {
  const wall = Date.UTC(local.y, local.mo - 1, local.d, local.h, local.mi, local.s)
  // Offsets a day either side bracket any single transition.
  const before = offsetMs(wall - DAY_MS, timeZone)
  const after = offsetMs(wall + DAY_MS, timeZone)
  const candidates = [wall - before, wall - after].filter((c) => wallClockMs(c, timeZone) === wall)
  if (candidates.length > 0) return new Date(Math.min(...candidates))
  // Nonexistent: applying the pre-transition offset lands after the gap.
  return new Date(wall - before)
}
