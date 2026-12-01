import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { mapMoodleCalendar, mapMoodleEvent } from '@/ical/moodle'
import { parseICal, type IcalEvent } from '@/ical/parse'

const text = readFileSync(
  join(process.cwd(), 'fixtures/moodle/2026-11-29.ics'),
  'utf8',
)

const ev = (over: Partial<IcalEvent>): IcalEvent => ({
  uid: 'u@m',
  summary: 'תאריך הגשה בוחן 3',
  description: '',
  categories: ['קורס (2027_1_6_11129)'],
  start: '2026-11-29T21:59:00.000Z',
  end: null,
  lastModified: null,
  location: '',
  ...over,
})

describe('mapMoodleCalendar (real fixture)', () => {
  const { items, skipped } = mapMoodleCalendar(text)

  it('maps all 8 events with none skipped', () => {
    expect(skipped).toBe(0)
    expect(items).toHaveLength(8)
  })

  it('maps quiz open', () => {
    expect(items.find((i) => i.sourceUid === '497@moodle27.braude.ac.il')).toEqual({
      sourceUid: '497@moodle27.braude.ac.il',
      kind: 'quiz_open',
      title: 'בוחן 4',
      dueAt: '2026-11-25T22:01:00.000Z',
      course: {
        code: '11129',
        rawCode: '2027_1_6_11129',
        name: 'טורים, התמרות ומשוואות דיפרנציאליות',
      },
    })
  })

  it('maps an assignment whose title contains an apostrophe', () => {
    expect(items.find((i) => i.sourceUid === '3437@moodle27.braude.ac.il')).toEqual({
      sourceUid: '3437@moodle27.braude.ac.il',
      kind: 'assignment',
      title: "מטלה מס' 1 - מושגי יסוד בקינמטיקה",
      dueAt: '2026-11-26T06:00:00.000Z',
      course: {
        code: '61181',
        rawCode: '2027_1_6_61181',
        name: 'פיזיקה להנדסת תכנה',
      },
    })
  })

  it('maps quiz close', () => {
    const q = items.find((i) => i.sourceUid === '508@moodle27.braude.ac.il')
    expect(q?.kind).toBe('quiz_close')
    expect(q?.title).toBe('בוחן 3')
  })

  it('has the expected kind distribution', () => {
    const count = (k: string) => items.filter((i) => i.kind === k).length
    expect(count('assignment')).toBe(5)
    expect(count('quiz_close')).toBe(2)
    expect(count('quiz_open')).toBe(1)
  })

  it('maps the quiz_close dueAt and course code', () => {
    const q = items.find((i) => i.sourceUid === '508@moodle27.braude.ac.il')
    expect(q?.dueAt).toBe('2026-11-29T21:59:00.000Z')
    expect(q?.course.code).toBe('11129')
  })

  it('parses the fixture to 8 events', () => {
    expect(parseICal(text)).toHaveLength(8)
  })
})

describe('mapMoodleEvent', () => {
  it('returns null for an unknown summary', () => {
    expect(mapMoodleEvent(ev({ summary: 'משהו אחר' }))).toBeNull()
  })

  it('returns null without categories', () => {
    expect(mapMoodleEvent(ev({ categories: [] }))).toBeNull()
  })

  it('returns null for categories not matching the course pattern', () => {
    expect(mapMoodleEvent(ev({ categories: ['קורס ללא קוד'] }))).toBeNull()
  })

  it('trims text', () => {
    const m = mapMoodleEvent(ev({ summary: "  יש להגיש את '  מטלה  '  " }))
    expect(m?.title).toBe('מטלה')
  })

  it('counts unknown events as skipped in a whole file', () => {
    const cal =
      'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:1\r\nSUMMARY:משהו אחר\r\nDTSTART:20261129T215900Z\r\nCATEGORIES:קורס (2027_1_6_11129)\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n'
    expect(mapMoodleCalendar(cal)).toEqual({ items: [], skipped: 1 })
  })

  it('counts parser-dropped events as skipped', () => {
    const cal =
      'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:x\r\nDTSTART:20261129T215900Z\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:2\r\nDTSTART:20261129T215900Z\r\n'
    expect(mapMoodleCalendar(cal)).toEqual({ items: [], skipped: 2 })
  })
})
