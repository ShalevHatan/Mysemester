import { normalizeCourseName, splitLecturer } from '@/domain/course-name'
import { parseICalDetailed, type IcalEvent } from '@/ical/parse'

/** A course as the Yedion names it. `nameKey` is the normalized name that courses are matched by. */
export type CourseRef = { name: string; nameKey: string }

/** What a Yedion export holds: class sessions, exams, holiday and term markers, and the terms' dates. */
export type YedionPayload = {
  sessions: {
    sourceUid: string
    course: CourseRef
    startsAt: string
    endsAt: string
    sessionType: 'lecture' | 'tutorial' | 'unknown'
    room: string | null
    cancelled: boolean
  }[]
  exams: {
    sourceUid: string
    course: CourseRef
    kind: 'midterm' | 'moed_a' | 'moed_b' | 'other'
    moed: number | null
    startsAt: string
    endsAt: string
    location: string | null
    registered: boolean | null
  }[]
  markers: {
    sourceUid: string
    kind: 'holiday' | 'term_start' | 'term_end'
    title: string
    startsAt: string
    endsAt: string
  }[]
  terms: { label: string; startsOn: string; endsOn: string }[]
  skipped: number
}

const HOLIDAY_DESC = 'חגי ישראל ומועדיו'
const TERM_DESC = 'מועדי פתיחה וסיום סמסטרים במהלך השנה'
const SESSION_PREFIX = 'סוג מפגש: '
const CANCELLED_SUFFIX = ' ** השיעור מבוטל **'
const EXAM_RE = /^מבחן מועד (\d+) (הרצאה|בחינות אמצע) - (בחינה [^ ]+) (.+)$/
// [^{}] and not [^}]: on a run of "{{" with no "}}", each attempt must stop at the next brace
// instead of scanning to the end of the text (quadratic time on a hostile export).
const TEMPLATE_RE = /\{\{[^{}]*\}\}/g

/** The text without the Yedion's `{{...}}` placeholders. */
const clean = (s: string) => s.replace(TEMPLATE_RE, '').trim()
/** A course by its name as written, with the key it is matched by. */
const ref = (name: string): CourseRef => ({ name, nameKey: normalizeCourseName(name) })

const localDateFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jerusalem',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
/** The Jerusalem day of an instant, "YYYY-MM-DD". */
const localDate = (iso: string) => localDateFmt.format(new Date(iso))

type SessionPart = { e: IcalEvent; type: 'lecture' | 'tutorial' | 'unknown'; summary: string; cancelled: boolean }

/** A whole Yedion export, sorted by each event's description and summary. `skipped` counts the events it could not use. */
export function mapYedionCalendar(text: string): YedionPayload {
  const { events, dropped } = parseICalDetailed(text)
  const out: YedionPayload = { sessions: [], exams: [], markers: [], terms: [], skipped: dropped }
  const sessionParts: SessionPart[] = []
  const examEvents: { e: IcalEvent; m: RegExpExecArray; description: string }[] = []

  for (const e of events) {
    const description = e.description.trim()
    const summary = clean(e.summary)
    const end = e.end ?? e.start

    if (description === HOLIDAY_DESC) {
      out.markers.push({ sourceUid: e.uid, kind: 'holiday', title: summary, startsAt: e.start, endsAt: end })
      continue
    }
    if (description === TERM_DESC) {
      const start = /^שבוע תחילת (.+)$/.exec(summary)
      const fin = /^סיום (.+)$/.exec(summary)
      const kind = start ? 'term_start' : fin ? 'term_end' : null
      if (!kind) {
        out.skipped++
        continue
      }
      out.markers.push({ sourceUid: e.uid, kind, title: summary, startsAt: e.start, endsAt: end })
      continue
    }
    if (description.startsWith(SESSION_PREFIX)) {
      const typeText = description.slice(SESSION_PREFIX.length).trim().split(/\s+/)[0]
      const type = typeText === 'הרצאה' ? 'lecture' : typeText === 'תרגיל' ? 'tutorial' : 'unknown'
      const hadSuffix = e.summary.trim().endsWith(CANCELLED_SUFFIX.trim())
      const stripped = hadSuffix ? e.summary.trim().slice(0, -CANCELLED_SUFFIX.trim().length) : e.summary
      const cancelled = hadSuffix || description.includes('השיעור בוטל') || description.includes('{{LessonCancelled}}')
      sessionParts.push({ e, type, summary: clean(stripped), cancelled })
      continue
    }
    const m = EXAM_RE.exec(summary)
    if (m) {
      examEvents.push({ e, m, description })
      continue
    }
    out.skipped++
  }

  const courseNames = new Map<string, string>()
  for (const { e, type, summary, cancelled } of sessionParts) {
    // The lecturer's name is dropped: no screen shows it, so it is not kept (security audit, Dec 2026).
    const { course } = splitLecturer(summary)
    const c = ref(course)
    courseNames.set(c.nameKey, c.name)
    out.sessions.push({
      sourceUid: e.uid,
      course: c,
      startsAt: e.start,
      endsAt: e.end ?? e.start,
      sessionType: type,
      room: clean(e.location) || null,
      cancelled,
    })
  }

  const known = [...courseNames.entries()].sort((a, b) => b[0].length - a[0].length)
  for (const { e, m, description } of examEvents) {
    const rest = m[4].trim()
    const restKey = normalizeCourseName(rest)
    const hit = known.find(([key]) => restKey === key || restKey.endsWith(' ' + key))
    const name = hit ? hit[1] : splitLecturer(rest).course
    const moed = Number(m[1])
    const kind =
      m[2] === 'בחינות אמצע' ? 'midterm' : moed === 1 ? 'moed_a' : moed === 2 ? 'moed_b' : 'other'
    const loc = clean(e.location)
    out.exams.push({
      sourceUid: e.uid,
      course: ref(name),
      kind,
      moed,
      startsAt: e.start,
      endsAt: e.end ?? e.start,
      location: loc === '' || loc === 'טרם נקבע' ? null : loc,
      registered: description.includes('לא רשום למבחן')
        ? false
        : description.includes('רשום למבחן')
          ? true
          : null,
    })
  }

  const labels = new Map<string, { starts: string[]; ends: string[] }>()
  for (const mk of out.markers) {
    if (mk.kind === 'holiday') continue
    const label = (mk.kind === 'term_start' ? /^שבוע תחילת (.+)$/ : /^סיום (.+)$/).exec(mk.title)?.[1]
    if (!label) continue
    const entry = labels.get(label) ?? { starts: [], ends: [] }
    ;(mk.kind === 'term_start' ? entry.starts : entry.ends).push(localDate(mk.startsAt))
    labels.set(label, entry)
  }
  for (const [label, { starts, ends }] of labels) {
    if (!starts.length || !ends.length) continue
    out.terms.push({ label, startsOn: starts.sort()[0], endsOn: ends.sort()[0] })
  }
  return out
}
