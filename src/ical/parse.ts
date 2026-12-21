import { zonedLocalToUtc } from '@/ical/zoned-time'

/** A VEVENT, with the fields the app reads. */
export type IcalEvent = {
  uid: string
  summary: string
  description: string
  categories: string[]
  /** ISO UTC */
  start: string
  end: string | null
  lastModified: string | null
  location: string
  /** The URL property, trimmed; '' when absent. */
  url: string
}

/** A date the parser will not read (another time zone, an all-day value, a date that does not exist). It never guesses one. */
class UnsupportedDateError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UnsupportedDateError'
  }
}

/** The input is not an iCalendar file (no BEGIN:VCALENDAR line), e.g. an empty body or a login page. */
export class NotACalendarError extends Error {
  constructor() {
    super('input has no BEGIN:VCALENDAR line')
    this.name = 'NotACalendarError'
  }
}

type Line = { name: string; params: string; value: string }

/** The text as logical lines: a line that starts with a space or a tab continues the one before it (iCalendar folding). */
function unfold(text: string): string[] {
  const out: string[] = []
  for (const raw of text.split(/\r\n|\n|\r/)) {
    if ((raw.startsWith(' ') || raw.startsWith('\t')) && out.length > 0) {
      out[out.length - 1] += raw.slice(1)
    } else {
      out.push(raw)
    }
  }
  return out
}

/** `NAME;PARAMS:value` taken apart, name and params in capitals. Null for a line with no name. */
function parseLine(line: string): Line | null {
  const colon = line.indexOf(':')
  if (colon <= 0) return null
  const head = line.slice(0, colon)
  const semi = head.indexOf(';')
  const name = (semi === -1 ? head : head.slice(0, semi)).toUpperCase()
  const params = semi === -1 ? '' : head.slice(semi + 1).toUpperCase()
  return { name, params, value: line.slice(colon + 1) }
}

/** Undoes iCalendar's escapes: backslash-n is a line break; a backslash before `\`, `;` or `,` leaves the character itself. */
function unescapeText(s: string): string {
  return s.replace(/\\([\\;,nN])/g, (_, c: string) =>
    c === 'n' || c === 'N' ? '\n' : c,
  )
}

/** Split on commas not preceded by a backslash, then unescape each part. */
function splitList(s: string): string[] {
  const parts: string[] = []
  let cur = ''
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (ch === '\\' && i + 1 < s.length) {
      cur += ch + s[i + 1]
      i++
    } else if (ch === ',') {
      parts.push(cur)
      cur = ''
    } else {
      cur += ch
    }
  }
  parts.push(cur)
  return parts.map(unescapeText).filter((p) => p !== '')
}

/**
 * A date-time line as ISO UTC. Read: a UTC time (ends in Z), or a local time with
 * TZID=Asia/Jerusalem. Anything else (another zone, a date with no time, a date that does not
 * exist) throws UnsupportedDateError.
 */
function parseDate(l: Line): string {
  const tzid = /(?:^|;)TZID=([^;]*)/.exec(l.params)?.[1]
  if (tzid !== undefined && tzid !== 'ASIA/JERUSALEM') {
    throw new UnsupportedDateError(`${l.name}: TZID is not supported`)
  }
  if (l.params.includes('VALUE=DATE') && !l.params.includes('VALUE=DATE-TIME')) {
    throw new UnsupportedDateError(`${l.name}: DATE values are not supported`)
  }
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(l.value.trim())
  if (!m || (tzid !== undefined && m[7] === 'Z') || (tzid === undefined && m[7] !== 'Z')) {
    throw new UnsupportedDateError(`${l.name}: unsupported date format`)
  }
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map(Number)
  // Date.UTC rolls 31 February over to March and hour 25 to the next day: a wrong date, not an error.
  if (mo < 1 || mo > 12 || d < 1 || d > new Date(Date.UTC(y, mo, 0)).getUTCDate() || h > 23 || mi > 59 || s > 60) {
    throw new UnsupportedDateError(`${l.name}: the date does not exist`)
  }
  const date =
    tzid !== undefined
      ? zonedLocalToUtc({ y, mo, d, h, mi, s }, 'Asia/Jerusalem')
      : new Date(Date.UTC(y, mo - 1, d, h, mi, s))
  if (Number.isNaN(date.getTime())) {
    throw new UnsupportedDateError(`${l.name}: invalid date`)
  }
  return date.toISOString()
}

/** The events only; parseICalDetailed also says how many were dropped. */
export function parseICal(text: string): IcalEvent[] {
  return parseICalDetailed(text).events
}

/**
 * `dropped` counts VEVENTs that began but did not yield an event: unterminated, without a UID, or
 * with a start the parser does not read. One such event never fails the file; a caller that got
 * nothing but dropped events decides what that means (run-source-sync: 'unrecognized').
 */
export function parseICalDetailed(text: string): {
  events: IcalEvent[]
  dropped: number
} {
  const events: IcalEvent[] = []
  let dropped = 0
  let cur: Line[] | null = null
  // How deep inside components nested in the current event (a VALARM) the line is.
  let nested = 0
  let isCalendar = false

  for (const raw of unfold(text.replace(/^\uFEFF/, ''))) {
    const line = parseLine(raw)
    if (!line) continue
    // Component names are case-insensitive (RFC 5545), and some exporters leave a space after them.
    const component = line.name === 'BEGIN' || line.name === 'END' ? line.value.trim().toUpperCase() : ''
    if (line.name === 'BEGIN' && component === 'VCALENDAR') isCalendar = true
    if (line.name === 'BEGIN' && component === 'VEVENT') {
      if (cur) dropped++ // previous event never terminated
      cur = []
      nested = 0
    } else if (line.name === 'END' && component === 'VEVENT') {
      if (cur) {
        const ev = build(cur)
        if (ev) events.push(ev)
        else dropped++
      }
      cur = null
      nested = 0
    } else if (cur && line.name === 'BEGIN') {
      nested++
    } else if (cur && line.name === 'END') {
      nested = Math.max(0, nested - 1)
    } else if (cur && nested === 0) {
      // A nested component's DESCRIPTION or SUMMARY is its own, not the event's.
      cur.push(line)
    }
  }
  if (cur) dropped++ // unterminated at end of input
  // Without this, an empty or non-calendar body would look like "no events" and
  // flag every future item as missing.
  if (!isCalendar) throw new NotACalendarError()
  return { events, dropped }
}

/** parseDate, with null for a missing line or a date the parser does not read. */
function tryParseDate(l: Line | undefined): string | null {
  if (!l) return null
  try {
    return parseDate(l)
  } catch (err) {
    if (err instanceof UnsupportedDateError) return null
    throw err
  }
}

/** The event of one VEVENT's lines, or null when it has no UID or no readable start. */
function build(lines: Line[]): IcalEvent | null {
  const get = (n: string) => lines.find((l) => l.name === n)
  const uid = get('UID')?.value.trim()
  if (!uid) return null
  const start = tryParseDate(get('DTSTART'))
  if (!start) return null
  const dtend = get('DTEND')
  const lm = get('LAST-MODIFIED')
  return {
    uid,
    summary: unescapeText(get('SUMMARY')?.value ?? ''),
    description: unescapeText(get('DESCRIPTION')?.value ?? ''),
    location: unescapeText(get('LOCATION')?.value ?? ''),
    url: (get('URL')?.value ?? '').trim(),
    categories: lines
      .filter((l) => l.name === 'CATEGORIES')
      .flatMap((l) => splitList(l.value)),
    start,
    end: tryParseDate(dtend),
    lastModified: tryParseDate(lm),
  }
}
