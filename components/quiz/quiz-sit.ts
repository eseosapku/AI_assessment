/**
 * Small pure helpers for the quiz-taking page: the words it says and the
 * state of each number in the number row. Kept apart from the page so they
 * can be tested without rendering it.
 */

export interface PaperGroup {
  start: number
  end: number
  number: number
}

/**
 * "Question 4 is still blank." / "Questions 4 and 7 are still blank." /
 * "9 questions are still blank." Past six the list stops being readable,
 * so it becomes a count. Empty input gives an empty string.
 */
export function blankSentence(numbers: readonly number[]): string {
  const n = numbers.filter((x) => Number.isFinite(x))
  if (n.length === 0) return ''
  if (n.length > 6) return `${n.length} questions are still blank.`
  if (n.length === 1) return `Question ${n[0]} is still blank.`
  return `Questions ${n.slice(0, -1).join(', ')} and ${n[n.length - 1]} are still blank.`
}

/**
 * Marks one question is worth. A multiple-choice question carries no `marks`
 * field and is marked out of one, which is how the page scores it.
 */
export function questionMarks(q: { marks?: unknown } | null | undefined): number {
  const m = Number(q?.marks)
  return Number.isFinite(m) && m > 0 ? m : 1
}

/** "1 mark", "3 marks". */
export function marksLabel(n: number): string {
  return `${n} mark${n === 1 ? '' : 's'}`
}

/**
 * The line that says a figure is shared: "Questions 3 and 4 use this figure."
 * The figure group counts raw question positions; the page numbers whole
 * questions (parts stay together), so the positions are turned into numbers
 * first. Null when the figure belongs to one numbered question only.
 */
export function sharedFigureLine(
  figureGroup: { startIndex: number; endIndex: number } | null | undefined,
  groups: readonly PaperGroup[],
): string | null {
  if (!figureGroup) return null
  const numberAt = (i: number) => groups.find((g) => i >= g.start && i < g.end)?.number
  const first = numberAt(figureGroup.startIndex)
  const last = numberAt(figureGroup.endIndex)
  if (first === undefined || last === undefined || first === last) return null
  return last - first === 1
    ? `Questions ${first} and ${last} use this figure.`
    : `Questions ${first} to ${last} use this figure.`
}

export interface NumberState {
  current: boolean
  answered: boolean
  /** Landed on and left blank. Not the same as never reached. */
  seen: boolean
  flagged: boolean
}

/** What one number in the number row shows. Answered and current can both be true. */
export function numberState(
  groupIndex: number,
  input: {
    currentGroup: number
    answered: ReadonlySet<number>
    visited: ReadonlySet<number>
    flagged: boolean
  },
): NumberState {
  const answered = input.answered.has(groupIndex)
  return {
    current: groupIndex === input.currentGroup,
    answered,
    seen: !answered && input.visited.has(groupIndex),
    flagged: input.flagged,
  }
}

/** The spoken name of a number in the row. */
export function numberLabel(number: number, s: NumberState): string {
  const parts = [`Question ${number}`, s.answered ? 'answered' : 'not answered']
  if (s.flagged) parts.push('flagged')
  return parts.join(', ')
}

/** The small line above the title: what kind of sitting this is. */
export function sitKicker(input: {
  assignment: boolean
  retake: boolean
  examStyle: boolean
  checkpoint?: { mode?: 'paper' | 'practice'; component?: string; strand?: string } | null
}): string {
  if (input.assignment) return 'Class assignment'
  if (input.checkpoint) {
    const kind = input.checkpoint.mode === 'practice' ? 'Checkpoint practice' : 'Checkpoint paper'
    const detail = input.checkpoint.mode === 'practice' ? input.checkpoint.strand : input.checkpoint.component
    return detail ? `${kind} · ${detail}` : kind
  }
  if (input.retake) return 'Retake'
  if (input.examStyle) return 'Exam-style paper'
  return 'Practice quiz'
}

/** Word count, as the long-answer box shows it. */
export function wordCount(text: string | null | undefined): number {
  return String(text ?? '').split(/\s+/).filter(Boolean).length
}
