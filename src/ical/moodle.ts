import { parseICalDetailed, type IcalEvent } from '@/ical/parse'

/** An event of the Moodle export that the app keeps: an assignment's due time, or a quiz closing or opening. */
export type MoodleItem = {
  sourceUid: string
  kind: 'assignment' | 'quiz_close' | 'quiz_open'
  title: string
  dueAt: string
  /** A link into Moodle for this event, always on MOODLE_ORIGIN; null when none can be derived. */
  url: string | null
  course: { code: string; rawCode: string; name: string; url: string | null }
}

/** The only origin a stored Moodle link may point at. */
export const MOODLE_ORIGIN = 'https://moodle27.braude.ac.il'
const MOODLE_HOST = 'moodle27.braude.ac.il'

const COURSE_RE = /^(.*) \((\d{4}_\d+_\d+_(\d+))\)$/
// Moodle's export writes UID as `<calendar event id>@<site host>`.
const UID_RE = /^(\d{1,18})@([^@\s]+)$/
const SUMMARY_PATTERNS: Array<[RegExp, MoodleItem['kind']]> = [
  [/^יש להגיש את '(.*)'$/, 'assignment'],
  [/^תאריך הגשה (.+)$/, 'quiz_close'],
  [/^נפתח ב (.+)$/, 'quiz_open'],
]

/**
 * The normalized form (URL.href) of an https URL on exactly MOODLE_ORIGIN (no other
 * port, no userinfo), or null for anything else.
 */
export function normalizeMoodleUrl(value: string | null | undefined): string | null {
  if (!value) return null
  let u: URL
  try {
    u = new URL(value)
  } catch {
    return null
  }
  return u.origin === MOODLE_ORIGIN && u.username === '' && u.password === '' ? u.href : null
}

/** Whether a link may be stored and shown as a Moodle link; see normalizeMoodleUrl. */
export function isMoodleUrl(value: string | null | undefined): value is string {
  return normalizeMoodleUrl(value) !== null
}

/**
 * The calendar day view of an event, anchored to it. Moodle's calendar/view.php has
 * no single-event view, but the day view lists the event with its link to the activity.
 */
export function moodleEventUrl(uid: string, dueAt: string): string | null {
  const m = UID_RE.exec(uid.trim())
  if (!m || m[2].toLowerCase() !== MOODLE_HOST) return null
  const ms = Date.parse(dueAt)
  if (Number.isNaN(ms)) return null
  return `${MOODLE_ORIGIN}/calendar/view.php?view=day&time=${Math.floor(ms / 1000)}#event_${m[1]}`
}

/**
 * The course page by shortname: Moodle's export puts the course shortname in
 * CATEGORIES, and course/view.php looks a course up by shortname via `name`.
 */
export function moodleCourseUrl(shortname: string): string | null {
  const s = shortname.trim()
  if (!s) return null
  return `${MOODLE_ORIGIN}/course/view.php?name=${encodeURIComponent(s)}`
}

/**
 * One Moodle event as an item, or null when it is not one the app keeps: its category must name a
 * course and its summary must be one of Moodle's Hebrew phrases (SUMMARY_PATTERNS).
 */
export function mapMoodleEvent(e: IcalEvent): MoodleItem | null {
  const category = (e.categories[0] ?? '').trim()
  const cat = COURSE_RE.exec(category)
  if (!cat) return null

  const summary = e.summary.trim()
  for (const [re, kind] of SUMMARY_PATTERNS) {
    const m = re.exec(summary)
    if (!m) continue
    const title = m[1].trim()
    if (!title) return null
    const explicit = normalizeMoodleUrl(e.url)
    return {
      sourceUid: e.uid,
      kind,
      title,
      dueAt: e.start,
      url: explicit ?? moodleEventUrl(e.uid, e.start),
      course: { code: cat[3], rawCode: cat[2], name: cat[1].trim(), url: moodleCourseUrl(category) },
    }
  }
  return null
}

/** A whole Moodle export. `skipped` counts the events the parser dropped and those that are not items. */
export function mapMoodleCalendar(text: string): {
  items: MoodleItem[]
  skipped: number
} {
  const items: MoodleItem[] = []
  const { events, dropped } = parseICalDetailed(text)
  let skipped = dropped
  for (const e of events) {
    const item = mapMoodleEvent(e)
    if (item) items.push(item)
    else skipped++
  }
  return { items, skipped }
}
