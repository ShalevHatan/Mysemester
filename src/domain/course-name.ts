const BIDI_RE = /[‎‏‪-‮]/g
// A title is written with the keyboard's quote marks, the Hebrew ones (׳ ״) or curly ones.
const LECTURER_RE = /\s(?:גב['׳’]|מר|ד["״“”]ר|פרופ['׳’]ח|פרופ['׳’])\s/g

export function normalizeCourseName(name: string): string {
  return name
    .replace(BIDI_RE, '')
    .replace(/[׳’]/g, "'")
    .replace(/[״“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[A-Z]/g, (c) => c.toLowerCase())
}

export function splitLecturer(text: string): { course: string; lecturer: string | null } {
  let last: RegExpExecArray | null = null
  for (const m of text.matchAll(LECTURER_RE)) last = m as RegExpExecArray
  if (!last) return { course: text, lecturer: null }
  return {
    course: text.slice(0, last.index).trim(),
    lecturer: text.slice(last.index + 1).trim(),
  }
}
