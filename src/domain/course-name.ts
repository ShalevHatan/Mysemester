const BIDI_RE = /[‎‏‪-‮]/g
// A title is written with the keyboard's quote marks, the Hebrew ones (׳ ״) or curly ones.
const LECTURER_RE = /\s(?:גב['׳’]|מר|ד["״“”]ר|פרופ['׳’]ח|פרופ['׳’])\s/g

/** The form course names are compared in: no direction marks, plain quote marks, single spaces, lowercase Latin letters. */
export function normalizeCourseName(name: string): string {
  return name
    .replace(BIDI_RE, '')
    .replace(/[׳’]/g, "'")
    .replace(/[״“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[A-Z]/g, (c) => c.toLowerCase())
}

/** "אלגברה ד״ר כהן" -> the course and the lecturer (title kept), cut at the last title in the text. No title: no lecturer. */
export function splitLecturer(text: string): { course: string; lecturer: string | null } {
  let last: RegExpExecArray | null = null
  for (const m of text.matchAll(LECTURER_RE)) last = m as RegExpExecArray
  if (!last) return { course: text, lecturer: null }
  return {
    course: text.slice(0, last.index).trim(),
    lecturer: text.slice(last.index + 1).trim(),
  }
}

/** The words of a course name: split on spaces, commas and brackets. Mirrors public.course_words. */
export function courseWords(name: string): string[] {
  return normalizeCourseName(name).split(/[\s,()]+/).filter(Boolean)
}

/** Every word of the Moodle name is in the Yedion name ("פיזיקה להנדסת תכנה" in "פיזיקה להנדסת תכנה ל'"). */
export function wordsMatch(moodleName: string, yedionName: string): boolean {
  const words = courseWords(moodleName)
  const yedion = new Set(courseWords(yedionName))
  return words.length > 0 && words.every((w) => yedion.has(w))
}
