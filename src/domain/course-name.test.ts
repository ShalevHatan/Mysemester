import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { normalizeCourseName, splitLecturer, wordsMatch } from '@/domain/course-name'

describe('splitLecturer', () => {
  it('splits on ד"ר and keeps the course suffix', () => {
    expect(splitLecturer(`פיזיקה להנדסת תכנה ל' ד"ר פרץ יוסי`)).toEqual({
      course: "פיזיקה להנדסת תכנה ל'",
      lecturer: 'ד"ר פרץ יוסי',
    })
  })
  it("splits on פרופ'ח", () => {
    expect(splitLecturer("מבוא לבינה מלאכותית פרופ'ח אברהם טל נועה")).toEqual({
      course: 'מבוא לבינה מלאכותית',
      lecturer: "פרופ'ח אברהם טל נועה",
    })
  })
  it("splits on גב'", () => {
    expect(splitLecturer("טכנולוגיות אינטרנט מתקדמות (WEB) גב' גבאי הילה").course).toBe(
      'טכנולוגיות אינטרנט מתקדמות (WEB)',
    )
  })
  it('splits on a title written with Hebrew or curly quote marks', () => {
    expect(splitLecturer('אלגוריתמים ד״ר ישראל ישראלי')).toEqual({ course: 'אלגוריתמים', lecturer: 'ד״ר ישראל ישראלי' })
    expect(splitLecturer('אלגוריתמים פרופ׳ ישראל ישראלי').course).toBe('אלגוריתמים')
    expect(splitLecturer('אלגוריתמים פרופ׳ח ישראל ישראלי').course).toBe('אלגוריתמים')
    expect(splitLecturer('אלגוריתמים גב’ ישראלה ישראלי').course).toBe('אלגוריתמים')
  })
  it('returns null lecturer without a title', () => {
    expect(splitLecturer('סמינר')).toEqual({ course: 'סמינר', lecturer: null })
  })
})

describe('normalizeCourseName', () => {
  it('trims, collapses spaces and strips bidi marks', () => {
    expect(normalizeCourseName('  מבוא  לבינה ‏מלאכותית ')).toBe('מבוא לבינה מלאכותית')
  })
  it('lowercases latin', () => {
    expect(normalizeCourseName('(Web)')).toBe(normalizeCourseName('(WEB)'))
  })
  it('unifies quotes', () => {
    expect(normalizeCourseName('ל’ ד״ר')).toBe('ל\' ד"ר')
  })
})

// The one table of cases shared with the SQL twin, public.course_name_key: it lives in
// the pgTAP test, between the $cases$ markers, and both sides must agree on every row.
const SQL_TEST = new URL('../../supabase/tests/database/011_course_name_key.test.sql', import.meta.url)
const SHARED = (() => {
  const m = /\$cases\$(\[[\s\S]*?\])\$cases\$/.exec(readFileSync(SQL_TEST, 'utf8'))
  if (!m) throw new Error('no $cases$ block in the pgTAP test')
  return JSON.parse(m[1]) as [string, string][]
})()

describe('normalizeCourseName on the cases shared with course_name_key (SQL)', () => {
  it('has the shared cases', () => {
    expect(SHARED.length).toBeGreaterThanOrEqual(10)
  })
  it.each(SHARED.map(([input, key], i) => [i + 1, input, key] as const))('case %i', (_n, input, key) => {
    expect(normalizeCourseName(input)).toBe(key)
  })
})

describe('wordsMatch', () => {
  it('finds the Moodle name inside a Yedion name with a suffix', () => {
    expect(wordsMatch('פיזיקה להנדסת תכנה', "פיזיקה להנדסת תכנה ל'")).toBe(true)
  })
  it('does not take a related course for it (לפיזיקה is not פיזיקה)', () => {
    expect(wordsMatch('פיזיקה להנדסת תכנה', 'מבוא לפיזיקה אקדמית להנדסת תכנה')).toBe(false)
    expect(wordsMatch('מבוא לפיזיקה אקדמית להנדסת תכנה', "פיזיקה להנדסת תכנה ל'")).toBe(false)
  })
  it('ignores commas, brackets and letter case', () => {
    expect(wordsMatch('טכנולוגיות אינטרנט מתקדמות (WEB)', 'טכנולוגיות אינטרנט מתקדמות (web) א')).toBe(true)
    expect(wordsMatch('טורים, התמרות', 'טורים התמרות')).toBe(true)
  })
  it('never matches an empty name', () => {
    expect(wordsMatch('  ', 'פיזיקה')).toBe(false)
  })
})
