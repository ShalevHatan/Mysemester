import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { NotACalendarError, parseICal, parseICalDetailed } from '@/ical/parse'

/** One event with this DTSTART line, after a good one: what the parser makes of the pair. */
const withGood = (dtstart: string) =>
  parseICalDetailed(
    `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:good\r\nDTSTART:20261129T215900Z\r\nEND:VEVENT\r\n` +
      `BEGIN:VEVENT\r\nUID:odd\r\n${dtstart}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`,
  )
/** The good event came through, and the odd one alone was dropped. */
const droppedAlone = (r: ReturnType<typeof parseICalDetailed>) => r.dropped === 1 && r.events.length === 1 && r.events[0].uid === 'good'

/** A calendar with one event made of these lines. */
const wrap = (body: string) =>
  `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\n${body}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`

describe('parseICal', () => {
  it('throws NotACalendarError for empty input', () => {
    expect(() => parseICal('')).toThrow(NotACalendarError)
  })

  it('throws NotACalendarError for input without a BEGIN:VCALENDAR line', () => {
    expect(() => parseICal('<html><body>login</body></html>')).toThrow(NotACalendarError)
    expect(() =>
      parseICal('BEGIN:VEVENT\r\nUID:1\r\nDTSTART:20261129T215900Z\r\nEND:VEVENT\r\n'),
    ).toThrow(NotACalendarError)
  })

  it('returns [] for a calendar with no events', () => {
    expect(parseICal('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n')).toEqual([])
  })

  it('accepts a BOM before BEGIN:VCALENDAR', () => {
    expect(parseICal('\uFEFFBEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n')).toEqual([])
  })

  it('parses basic fields and UTC dates', () => {
    const [e] = parseICal(
      wrap(
        'UID:1@x\r\nSUMMARY:hello\r\nDESCRIPTION:d\r\nDTSTART:20261129T215900Z\r\nDTEND:20261129T225900Z\r\nLAST-MODIFIED:20261125T180028Z',
      ),
    )
    expect(e).toEqual({
      uid: '1@x',
      summary: 'hello',
      description: 'd',
      categories: [],
      start: '2026-11-29T21:59:00.000Z',
      end: '2026-11-29T22:59:00.000Z',
      lastModified: '2026-11-25T18:00:28.000Z',
      location: '',
      url: '',
    })
  })

  it('reads the URL property, trimmed', () => {
    const [e] = parseICal(wrap('UID:1\r\nDTSTART:20261129T215900Z\r\nURL;VALUE=URI: https://x.example/a?b=1 '))
    expect(e.url).toBe('https://x.example/a?b=1')
  })

  it('sets end and lastModified to null when absent', () => {
    const [e] = parseICal(wrap('UID:1\r\nSUMMARY:s\r\nDTSTART:20261129T215900Z'))
    expect(e.end).toBeNull()
    expect(e.lastModified).toBeNull()
  })

  it('unfolds lines (CRLF + space or tab)', () => {
    const [a] = parseICal(wrap('UID:1\r\nSUMMARY:ab\r\n cd\r\n\tef\r\nDTSTART:20261129T215900Z'))
    expect(a.summary).toBe('abcdef')
  })

  it('unescapes text values', () => {
    const [e] = parseICal(
      wrap('UID:1\r\nSUMMARY:a\\,b\\;c\\nd\\\\e\r\nDTSTART:20261129T215900Z'),
    )
    expect(e.summary).toBe('a,b;c\nd\\e')
  })

  it('keeps an escaped comma inside a single category', () => {
    const [e] = parseICal(
      wrap('UID:1\r\nCATEGORIES:a\\, b (x)\r\nDTSTART:20261129T215900Z'),
    )
    expect(e.categories).toEqual(['a, b (x)'])
  })

  it('splits multiple categories on unescaped commas', () => {
    const [e] = parseICal(wrap('UID:1\r\nCATEGORIES:a,b\r\nDTSTART:20261129T215900Z'))
    expect(e.categories).toEqual(['a', 'b'])
  })

  it('drops an event in another time zone, never guessing its time, and keeps the rest of the file', () => {
    expect(droppedAlone(withGood('DTSTART;TZID=Europe/London:20261129T215900'))).toBe(true)
  })

  const jer = (v: string) =>
    parseICal(wrap(`UID:1\r\nDTSTART;TZID=Asia/Jerusalem:${v}`))[0].start

  it('parses Asia/Jerusalem TZID in winter (+02)', () => {
    expect(jer('20261204T080000')).toBe('2026-12-04T06:00:00.000Z')
  })

  it('parses Asia/Jerusalem TZID in summer (+03)', () => {
    expect(jer('20270601T080000')).toBe('2027-06-01T05:00:00.000Z')
  })

  it('shifts a nonexistent local time forward on DST start', () => {
    expect(jer('20270326T023000')).toBe('2027-03-26T00:30:00.000Z')
  })

  it('takes the first occurrence of an ambiguous local time on DST end', () => {
    expect(jer('20271031T013000')).toBe('2027-10-30T22:30:00.000Z')
  })

  it('parses DTEND with Jerusalem TZID', () => {
    const [e] = parseICal(
      wrap('UID:1\r\nDTSTART:20261204T060000Z\r\nDTEND;TZID=Asia/Jerusalem:20261204T100000'),
    )
    expect(e.end).toBe('2026-12-04T08:00:00.000Z')
  })

  it('parses LOCATION, empty when absent', () => {
    const [a] = parseICal(wrap('UID:1\r\nDTSTART:20261204T060000Z\r\nLOCATION:702 L L בראודה'))
    expect(a.location).toBe('702 L L בראודה')
    const [b] = parseICal(wrap('UID:2\r\nDTSTART:20261204T060000Z'))
    expect(b.location).toBe('')
  })

  it('parses the Yedion fixture fully', () => {
    const text = readFileSync('fixtures/yedion/2026-12-01.ics', 'utf8')
    const r = parseICalDetailed(text)
    expect(r.events).toHaveLength(215)
    expect(r.dropped).toBe(0)
  })

  it('drops an all-day event (VALUE=DATE) and keeps the rest of the file', () => {
    expect(droppedAlone(withGood('DTSTART;VALUE=DATE:20261129'))).toBe(true)
  })

  it('skips events without UID', () => {
    expect(parseICal(wrap('SUMMARY:x\r\nDTSTART:20261129T215900Z'))).toEqual([])
  })

  it('accepts LF-only line endings', () => {
    const text = 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:1\nDTSTART:20261129T215900Z\nEND:VEVENT\nEND:VCALENDAR\n'
    expect(parseICal(text)).toHaveLength(1)
  })

  it('counts an unterminated event as dropped', () => {
    const text =
      'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:1\r\nDTSTART:20261129T215900Z\r\nBEGIN:VEVENT\r\nUID:2\r\nDTSTART:20261129T215900Z\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:3\r\nDTSTART:20261129T215900Z\r\n'
    const r = parseICalDetailed(text)
    expect(r.events.map((e) => e.uid)).toEqual(['2'])
    expect(r.dropped).toBe(2)
  })

  it('counts an event without UID or DTSTART as dropped', () => {
    const r = parseICalDetailed(
      wrap('SUMMARY:x\r\nDTSTART:20261129T215900Z') + wrap('UID:1\r\nSUMMARY:x'),
    )
    expect(r).toEqual({ events: [], dropped: 2 })
  })

  it('ignores garbage lines', () => {
    const r = parseICalDetailed(
      wrap('garbage\r\nUID:1\r\n:::\r\nDTSTART:20261129T215900Z'),
    )
    expect(r.events).toHaveLength(1)
    expect(r.dropped).toBe(0)
  })

  it('parses a file starting with a BOM', () => {
    expect(parseICal('﻿' + wrap('UID:1\r\nDTSTART:20261129T215900Z'))).toHaveLength(1)
  })

  it('turns a malformed DTEND / LAST-MODIFIED into null', () => {
    const [e] = parseICal(
      wrap('UID:1\r\nDTSTART:20261129T215900Z\r\nDTEND:garbage\r\nLAST-MODIFIED;TZID=X:20261129T215900'),
    )
    expect(e.end).toBeNull()
    expect(e.lastModified).toBeNull()
  })

  it('drops an event with a malformed DTSTART and keeps the rest of the file', () => {
    expect(droppedAlone(withGood('DTSTART:garbage'))).toBe(true)
  })

  it('drops an event whose date does not exist instead of rolling it over', () => {
    for (const v of ['20270231T100000Z', '20270101T250000Z', '20271301T100000Z', '20270100T100000Z', '20270101T106000Z']) {
      expect(droppedAlone(withGood(`DTSTART:${v}`)), v).toBe(true)
    }
    expect(droppedAlone(withGood('DTSTART;TZID=Asia/Jerusalem:20270231T100000'))).toBe(true)
  })

  it('accepts 29 February only in a leap year', () => {
    expect(parseICal(wrap('UID:1\r\nDTSTART:20280229T100000Z'))[0].start).toBe('2028-02-29T10:00:00.000Z')
    expect(droppedAlone(withGood('DTSTART:20270229T100000Z'))).toBe(true)
  })

  it('ignores the lines of a component nested in the event (VALARM)', () => {
    const [e] = parseICal(
      wrap(
        'UID:1\r\nDTSTART:20261129T215900Z\r\nSUMMARY:the event\r\n' +
          'BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:the alarm\r\nSUMMARY:alarm summary\r\nTRIGGER:-PT15M\r\nEND:VALARM',
      ),
    )
    expect(e.summary).toBe('the event')
    expect(e.description).toBe('')
  })

  it('reads the lines that follow a nested component', () => {
    const [e] = parseICal(
      wrap('UID:1\r\nDTSTART:20261129T215900Z\r\nBEGIN:VALARM\r\nDESCRIPTION:the alarm\r\nEND:VALARM\r\nLOCATION:room 5'),
    )
    expect(e.location).toBe('room 5')
  })

  it('reads component names in any letter case, with spaces after them', () => {
    const text = 'begin:vcalendar\r\nbegin:vevent \r\nUID:1\r\nDTSTART:20261129T215900Z\r\nend:VEvent \r\nend:vcalendar\r\n'
    expect(parseICalDetailed(text)).toMatchObject({ events: [{ uid: '1' }], dropped: 0 })
  })
})
