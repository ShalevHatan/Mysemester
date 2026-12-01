import { zonedLocalToUtc } from '@/ical/zoned-time'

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

export class UnsupportedDateError extends Error {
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

function parseLine(line: string): Line | null {
  const colon = line.indexOf(':')
  if (colon <= 0) return null
  const head = line.slice(0, colon)
  const semi = head.indexOf(';')
  const name = (semi === -1 ? head : head.slice(0, semi)).toUpperCase()
  const params = semi === -1 ? '' : head.slice(semi + 1).toUpperCase()
  return { name, params, value: line.slice(colon + 1) }
}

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
  const [, y, mo, d, h, mi, s] = m
  const date =
    tzid !== undefined
      ? zonedLocalToUtc({ y: +y, mo: +mo, d: +d, h: +h, mi: +mi, s: +s }, 'Asia/Jerusalem')
      : new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +s))
  if (Number.isNaN(date.getTime())) {
    throw new UnsupportedDateError(`${l.name}: invalid date`)
  }
  return date.toISOString()
}

export function parseICal(text: string): IcalEvent[] {
  return parseICalDetailed(text).events
}

/** `dropped` counts VEVENTs that began but did not yield an event. */
export function parseICalDetailed(text: string): {
  events: IcalEvent[]
  dropped: number
} {
  const events: IcalEvent[] = []
  let dropped = 0
  let cur: Line[] | null = null
  let isCalendar = false

  for (const raw of unfold(text.replace(/^\uFEFF/, ''))) {
    const line = parseLine(raw)
    if (!line) continue
    if (line.name === 'BEGIN' && line.value.trim().toUpperCase() === 'VCALENDAR') isCalendar = true
    if (line.name === 'BEGIN' && line.value === 'VEVENT') {
      if (cur) dropped++ // previous event never terminated
      cur = []
    } else if (line.name === 'END' && line.value === 'VEVENT') {
      if (cur) {
        const ev = build(cur)
        if (ev) events.push(ev)
        else dropped++
      }
      cur = null
    } else if (cur) {
      cur.push(line)
    }
  }
  if (cur) dropped++ // unterminated at end of input
  // Without this, an empty or non-calendar body would look like "no events" and
  // flag every future item as missing.
  if (!isCalendar) throw new NotACalendarError()
  return { events, dropped }
}

function tryParseDate(l: Line | undefined): string | null {
  if (!l) return null
  try {
    return parseDate(l)
  } catch (err) {
    if (err instanceof UnsupportedDateError) return null
    throw err
  }
}

function build(lines: Line[]): IcalEvent | null {
  const get = (n: string) => lines.find((l) => l.name === n)
  const uid = get('UID')?.value.trim()
  if (!uid) return null
  const dtstart = get('DTSTART')
  if (!dtstart) return null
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
    start: parseDate(dtstart),
    end: tryParseDate(dtend),
    lastModified: tryParseDate(lm),
  }
}
