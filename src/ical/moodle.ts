import { parseICalDetailed, type IcalEvent } from '@/ical/parse'

export type MoodleItem = {
  sourceUid: string
  kind: 'assignment' | 'quiz_close' | 'quiz_open'
  title: string
  dueAt: string
  course: { code: string; rawCode: string; name: string }
}

const COURSE_RE = /^(.*) \((\d{4}_\d+_\d+_(\d+))\)$/
const SUMMARY_PATTERNS: Array<[RegExp, MoodleItem['kind']]> = [
  [/^יש להגיש את '(.*)'$/, 'assignment'],
  [/^תאריך הגשה (.+)$/, 'quiz_close'],
  [/^נפתח ב (.+)$/, 'quiz_open'],
]

export function mapMoodleEvent(e: IcalEvent): MoodleItem | null {
  const cat = COURSE_RE.exec((e.categories[0] ?? '').trim())
  if (!cat) return null

  const summary = e.summary.trim()
  for (const [re, kind] of SUMMARY_PATTERNS) {
    const m = re.exec(summary)
    if (!m) continue
    const title = m[1].trim()
    if (!title) return null
    return {
      sourceUid: e.uid,
      kind,
      title,
      dueAt: e.start,
      course: { code: cat[3], rawCode: cat[2], name: cat[1].trim() },
    }
  }
  return null
}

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
