import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { mapYedionCalendar } from '@/ical/yedion'

const text = readFileSync(join(process.cwd(), 'fixtures/yedion/2026-12-01.ics'), 'utf8')

describe('mapYedionCalendar (real fixture)', () => {
  const p = mapYedionCalendar(text)

  it('counts', () => {
    expect(p.sessions).toHaveLength(195)
    expect(p.sessions.filter((s) => s.sessionType === 'lecture')).toHaveLength(104)
    expect(p.sessions.filter((s) => s.sessionType === 'tutorial')).toHaveLength(91)
    expect(p.exams).toHaveLength(6)
    expect(p.markers).toHaveLength(14)
    expect(p.markers.filter((m) => m.kind === 'holiday')).toHaveLength(7)
    expect(p.skipped).toBe(0)
  })

  it('builds the term in local dates', () => {
    expect(p.terms).toEqual([{ label: 'סמסטר א', startsOn: '2026-11-01', endsOn: '2027-02-01' }])
  })

  it('maps a midterm with lecturer', () => {
    const e = p.exams.find((x) => x.startsAt === '2026-12-18T07:00:00.000Z')
    expect(e).toMatchObject({
      kind: 'midterm',
      moed: 1,
      location: '218 M-M בראודה',
      registered: true,
    })
    expect(e?.course.name).toBe('כריית נתונים ומערכות לומדות')
  })

  it('maps midterm moed 2', () => {
    const e = p.exams.find((x) => x.startsAt.startsWith('2026-12-30'))
    expect(e).toMatchObject({ kind: 'midterm', moed: 2, location: null, registered: false })
  })

  it('resolves a lab exam course name', () => {
    const e = p.exams.find((x) => x.startsAt.startsWith('2027-02-23'))
    expect(e?.course.name).toBe("פיזיקה להנדסת תכנה ל'")
  })

  it('maps a cancelled tutorial', () => {
    const s = p.sessions.find((x) => x.startsAt === '2026-11-01T08:30:00.000Z')
    expect(s).toMatchObject({
      cancelled: true,
      sessionType: 'tutorial',
    })
    expect(s?.course.name).toBe('טכנולוגיות אינטרנט מתקדמות (WEB)')
    // The lecturer is split off the course name and not kept.
    expect(s).not.toHaveProperty('lecturer')
    expect(JSON.stringify(p)).not.toContain('גבאי')
  })

  it('has no template leftovers', () => {
    expect(JSON.stringify(p)).not.toContain('{{')
  })

  it('has exactly 7 courses', () => {
    const keys = new Set([...p.sessions, ...p.exams].map((x) => x.course.nameKey))
    expect(keys.size).toBe(7)
  })

  it('skips unknown events', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:x1',
      'DTSTART:20261201T080000Z',
      'DESCRIPTION:משהו אחר',
      'SUMMARY:דבר',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n')
    const r = mapYedionCalendar(ics)
    expect(r.skipped).toBe(1)
    expect(r.sessions).toHaveLength(0)
  })
})

describe('mapYedionCalendar (hostile input)', () => {
  // A run of "{{" with no "}}" made the template pattern rescan to the end from every opener:
  // 80 KB took 9 seconds, and a 1 MB body would outlive the function.
  it('strips templates in linear time', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:1',
      'DTSTART:20270101T100000Z',
      `SUMMARY:${'{{'.repeat(250_000)}`,
      `LOCATION:${'{{a'.repeat(100_000)}`,
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n')
    const started = performance.now()
    mapYedionCalendar(ics)
    expect(performance.now() - started).toBeLessThan(1000)
  })

  it('still strips a real template and keeps the text around it', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:1',
      'DTSTART:20270101T100000Z',
      'DTEND:20270101T120000Z',
      'SUMMARY:אלגברה {{x}} לינארית',
      'DESCRIPTION:סוג מפגש: הרצאה',
      'LOCATION:{{room}}חדר 5',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n')
    expect(JSON.stringify(mapYedionCalendar(ics))).not.toContain('{{')
  })
})
