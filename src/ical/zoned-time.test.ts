import { describe, expect, it } from 'vitest'
import { zonedLocalToUtc } from '@/ical/zoned-time'

/** A wall-clock time, in short. */
const L = (y: number, mo: number, d: number, h: number, mi: number, s = 0) => ({ y, mo, d, h, mi, s })

describe('zonedLocalToUtc', () => {
  it('winter +02', () => {
    expect(zonedLocalToUtc(L(2026, 12, 4, 8, 0), 'Asia/Jerusalem').toISOString()).toBe('2026-12-04T06:00:00.000Z')
  })
  it('summer +03', () => {
    expect(zonedLocalToUtc(L(2027, 6, 1, 8, 0), 'Asia/Jerusalem').toISOString()).toBe('2027-06-01T05:00:00.000Z')
  })
  it('nonexistent time shifts forward', () => {
    expect(zonedLocalToUtc(L(2027, 3, 26, 2, 30), 'Asia/Jerusalem').toISOString()).toBe('2027-03-26T00:30:00.000Z')
  })
  it('ambiguous time takes first occurrence', () => {
    expect(zonedLocalToUtc(L(2027, 10, 31, 1, 30), 'Asia/Jerusalem').toISOString()).toBe('2027-10-30T22:30:00.000Z')
  })
})
