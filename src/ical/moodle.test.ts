import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  isMoodleUrl,
  mapMoodleCalendar,
  mapMoodleEvent,
  moodleCourseUrl,
  moodleEventUrl,
} from '@/ical/moodle'
import { parseICal, type IcalEvent } from '@/ical/parse'

const text = readFileSync(
  join(process.cwd(), 'fixtures/moodle/2026-11-29.ics'),
  'utf8',
)

/** A Moodle event with defaults; each test overrides what it is about. */
const ev = (over: Partial<IcalEvent>): IcalEvent => ({
  uid: 'u@m',
  summary: 'תאריך הגשה בוחן 3',
  description: '',
  categories: ['קורס (2027_1_6_11129)'],
  start: '2026-11-29T21:59:00.000Z',
  end: null,
  lastModified: null,
  location: '',
  url: '',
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
      url: 'https://moodle27.braude.ac.il/calendar/view.php?view=day&time=1795644060#event_497',
      course: {
        code: '11129',
        rawCode: '2027_1_6_11129',
        name: 'טורים, התמרות ומשוואות דיפרנציאליות',
        url:
          'https://moodle27.braude.ac.il/course/view.php?name=' +
          encodeURIComponent('טורים, התמרות ומשוואות דיפרנציאליות (2027_1_6_11129)'),
      },
    })
  })

  it('maps an assignment whose title contains an apostrophe', () => {
    expect(items.find((i) => i.sourceUid === '3437@moodle27.braude.ac.il')).toEqual({
      sourceUid: '3437@moodle27.braude.ac.il',
      kind: 'assignment',
      title: "מטלה מס' 1 - מושגי יסוד בקינמטיקה",
      dueAt: '2026-11-26T06:00:00.000Z',
      url: 'https://moodle27.braude.ac.il/calendar/view.php?view=day&time=1795672800#event_3437',
      course: {
        code: '61181',
        rawCode: '2027_1_6_61181',
        name: 'פיזיקה להנדסת תכנה',
        url:
          'https://moodle27.braude.ac.il/course/view.php?name=' +
          encodeURIComponent('פיזיקה להנדסת תכנה (2027_1_6_61181)'),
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

describe('Moodle URLs', () => {
  it('every fixture item has an event URL and a course URL on the Moodle origin', () => {
    const { items } = mapMoodleCalendar(text)
    for (const i of items) {
      expect(isMoodleUrl(i.url)).toBe(true)
      expect(isMoodleUrl(i.course.url)).toBe(true)
    }
  })

  it('builds the day view of the event, anchored to its id', () => {
    expect(moodleEventUrl('3437@moodle27.braude.ac.il', '2026-11-26T06:00:00.000Z')).toBe(
      'https://moodle27.braude.ac.il/calendar/view.php?view=day&time=1795672800#event_3437',
    )
  })

  it('returns no event URL for a UID that is not <digits>@moodle27.braude.ac.il', () => {
    for (const uid of [
      'u@m',
      '12@evil.com',
      '12@moodle27.braude.ac.il.evil.com',
      '12@sub.moodle27.braude.ac.il',
      'abc@moodle27.braude.ac.il',
      '@moodle27.braude.ac.il',
      '1 2@moodle27.braude.ac.il',
    ]) {
      expect(moodleEventUrl(uid, '2026-11-26T06:00:00.000Z'), uid).toBeNull()
    }
  })

  it('accepts the host case-insensitively in the UID', () => {
    expect(moodleEventUrl('7@MOODLE27.Braude.AC.IL', '2026-11-26T06:00:00.000Z')).toBe(
      'https://moodle27.braude.ac.il/calendar/view.php?view=day&time=1795672800#event_7',
    )
  })

  it('encodes the course shortname into course/view.php?name=', () => {
    expect(moodleCourseUrl('a & b #1 (2027_1_6_1)')).toBe(
      'https://moodle27.braude.ac.il/course/view.php?name=a%20%26%20b%20%231%20(2027_1_6_1)',
    )
    expect(moodleCourseUrl('   ')).toBeNull()
  })

  it('prefers an explicit URL property on the Moodle origin', () => {
    const m = mapMoodleEvent(
      ev({ uid: '5@moodle27.braude.ac.il', url: 'https://moodle27.braude.ac.il/mod/assign/view.php?id=42' }),
    )
    expect(m?.url).toBe('https://moodle27.braude.ac.il/mod/assign/view.php?id=42')
  })

  it('stores an explicit URL in normalized form', () => {
    const m = mapMoodleEvent(
      ev({ uid: '5@moodle27.braude.ac.il', url: 'https://MOODLE27.braude.ac.il/mod/assign/view.php?id=42&x=a b' }),
    )
    expect(m?.url).toBe('https://moodle27.braude.ac.il/mod/assign/view.php?id=42&x=a%20b')
  })

  it('ignores an explicit URL off the Moodle origin and falls back to the UID', () => {
    for (const url of [
      'https://evil.com/x',
      'http://moodle27.braude.ac.il/x',
      'https://moodle27.braude.ac.il.evil.com/x',
      'https://moodle27.braude.ac.il@evil.com/x',
      'https://moodle27.braude.ac.il:8443/x',
      'javascript:alert(1)',
      'not a url',
    ]) {
      const m = mapMoodleEvent(ev({ uid: '5@moodle27.braude.ac.il', url }))
      expect(m?.url, url).toBe(
        'https://moodle27.braude.ac.il/calendar/view.php?view=day&time=1795989540#event_5',
      )
    }
  })

  it('stores null when neither a URL property nor a Moodle UID is present', () => {
    expect(mapMoodleEvent(ev({ uid: 'x@elsewhere' }))?.url).toBeNull()
  })

  it('isMoodleUrl only accepts https on the exact Moodle origin', () => {
    expect(isMoodleUrl('https://moodle27.braude.ac.il/')).toBe(true)
    expect(isMoodleUrl('https://MOODLE27.braude.ac.il/course/view.php?id=1')).toBe(true)
    expect(isMoodleUrl('https://moodle27.braude.ac.il')).toBe(true)
    expect(isMoodleUrl(null)).toBe(false)
    expect(isMoodleUrl('http://moodle27.braude.ac.il/')).toBe(false)
    expect(isMoodleUrl('https://moodle27.braude.ac.il:444/')).toBe(false)
    expect(isMoodleUrl('https://user@moodle27.braude.ac.il/')).toBe(false)
  })
})
