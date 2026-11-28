/**
 * A calculation's answer, as two boxes on screen and one string in storage.
 *
 * A real paper gives a calculation a working space and a separate answer line,
 * and so does the quiz page. Everything downstream (the grader, the saved
 * result, the review screen) still reads one written answer per question, so
 * the two boxes are joined into a single string with the final answer on its
 * own last line:
 *
 *   R = V ÷ I
 *   = 6.0 ÷ 0.40
 *   Answer: 15
 *
 * Nothing is trimmed while the learner types. Trimming would eat the space
 * they have just typed before the next word.
 */

const LABEL = 'Answer: '
const LAST_LINE = /(^|\n)Answer: ([^\n]*)$/

export interface CalcAnswer {
  working: string
  answer: string
}

/** Join the working and the final answer into the one string that is stored. */
export function joinCalcAnswer(working: string, answer: string): string {
  const w = String(working ?? '')
  // The answer box is one line. A pasted newline becomes a space.
  const a = String(answer ?? '').replace(/[\r\n]+/g, ' ')
  if (a === '') return w
  return w === '' ? `${LABEL}${a}` : `${w}\n${LABEL}${a}`
}

/** Split a stored answer back into the two boxes. */
export function splitCalcAnswer(stored: string | null | undefined): CalcAnswer {
  const s = String(stored ?? '')
  const m = LAST_LINE.exec(s)
  if (!m) return { working: s, answer: '' }
  return { working: s.slice(0, m.index), answer: m[2] }
}
