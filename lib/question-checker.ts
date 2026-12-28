/**
 * A second pair of eyes on every question, before a learner sees it.
 *
 * Ten papers were reviewed question by question on 2026-10-01: answers checked
 * against the reading text, every sum worked, every figure read. Only about a
 * third of the questions came through clean, on Nova Lite and on Nova Pro
 * alike. Most of what was wrong was not something a rule can see -- a mean of
 * 25, 15, 30 and 10 keyed as 12.5; "the phase before a full moon" keyed
 * "waning gibbous"; "Name one force acting on the bicycle" accepting only two
 * of the five right answers -- and all of it was obvious to a careful reader.
 *
 * So a careful reader checks. The generator is unchanged; this reads what it
 * wrote, mends the answer key or mark scheme where the question is sound and
 * only its answer is wrong, and removes the question where the question itself
 * is broken -- the route's top-up passes then write a replacement, which is
 * checked in turn. It never rewrites a question: a checker that writes
 * questions is a second generator with nobody checking it.
 *
 * Everything here is pure; the model call is the caller's.
 */

import { fixLatexInRawJson } from '@/lib/bedrock'

export interface CheckContext {
  subject: string
  /** "Primary Stage 6", "Lower Secondary Stage 9", "Cambridge Primary Stage 3 (age 8)"... */
  stage: string
  /**
   * What the learner's book teaches at this stage and what it has not taught
   * yet (lib/topic-briefs.ts). Without it "beyond the stage" is the checker's
   * own idea of the stage, which is the writer's mistake over again.
   */
  scope?: string
  /** The reading text every question on the paper is set on, if any. */
  passage?: string
  /** One line per OTHER question on the paper, for spotting repeats. */
  others: string[]
  /** A numbered question's parts are checked together at the book's actual level. */
  examPaper?: boolean
}

export interface Verdict {
  id: number
  verdict: 'ok' | 'fix' | 'drop'
  why?: string
  /** Every answer a marker should accept, for a one-word/one-number answer. */
  accepted?: string[]
  /** The letter of the one correct option of a ring-around ("C"); a number is read 0-based. */
  correct_option?: number | string
  /** The letters of every true statement of a tick list (["A", "D"]); numbers are read 0-based. */
  correct_options?: Array<number | string>
  /** For a table: the heading of the right column, for each row in order. */
  correct_columns?: string[]
  /** A replacement mark scheme with exactly one point per mark. */
  mark_scheme?: string[]
  model_answer?: string
  correct_pairs?: [number, number][]
  correct_order?: number[]
  correct_answers?: boolean[]
  correct_blanks?: string[]
  correct_index?: number
  /** A corrected explanation, when the shown one contradicts the answer. */
  explanation?: string
  /**
   * For a ring-around, whose key the checker is not shown: every option it
   * finds correct, judged one by one. One, and the key follows it; none or
   * two, and the question goes.
   */
  right?: Array<number | string>
  /** Why the right option is right, to the learner -- used when the key moves. */
  explain?: string
}

type Q = Record<string, any>

const RUBRIC = `You are checking questions an AI wrote for the curriculum and level named under PAPER, before a learner sees them. Work out every answer yourself -- do the arithmetic, check the science, find the answer in the reading text, read the figure data. Never trust the key you are shown. Report substantive, evidenced errors, not wording preferences.

A figure is described to you as FIGURE DATA (its exact numbers and labels), a list of the text drawn on it, or a description. Use only that. NEVER guess or invent what a figure shows: if a question's answer depends on values you were not given, judge only what you can see, and do not "work out" an answer from imagined values.

For each question give ONE verdict:

"ok"   -- the question is answerable from what the learner is shown, sensible for the stage, and its key/mark scheme is right.

"fix"  -- the QUESTION is sound but its answer is wrong or too narrow. Give the corrected field(s) only:
          "accepted": every answer a fair marker would accept (include common correct alternatives, singular/plural, with/without units) -- for a one-word or one-number answer
          "correct_option": the LETTER of the one right option, as printed -- for a ring-around (mcq), e.g. "C"
          "correct_options": the LETTERS of ALL true statements, as printed -- for a tick list, e.g. ["A", "D"]
          "correct_columns": the column heading for each row, in order -- for a table
          "mark_scheme": one creditable point per step the answer needs -- at least as many points as the scheme shown
          "model_answer": a complete corrected worked answer whenever a written mark scheme changes. Keep the scheme, model answer and explanation numerically consistent.
          For interactive questions, independently solve EVERY item and return the complete corrected key for its kind:
          "correct_pairs": [[leftIndex,rightIndex],...] for match (0-based indices into the printed arrays, not the order of the explanation)
          "correct_order": all item indices in the correct sequence for order
          "correct_answers": one boolean per statement for true_false
          "correct_blanks": one word-bank answer per blank, in blanks array order, for fill_blank
          "correct_index": the one item index for odd_one_out
          Use correct_options for multi_select and correct_columns for categorize.
          "explanation": a corrected explanation, when the one shown contradicts the right answer (the learner reads it after answering)
          For an open written answer ("name one...", "give a reason..."), accept valid alternatives in the mark scheme. Do not drop it merely for having multiple acceptable answers.

"drop" -- the QUESTION itself is broken. Drop it when ANY of these is true:
          - it needs something the learner cannot see or is not told (a figure, table, text, earlier part or data that is not there; a figure that does not show what it asks about)
          - it gives the answer away (the answer is in the question, its scenario, or printed on the figure)
          - it is beyond the stage named under PAPER: it needs content first taught at a LATER stage (judge by WHAT THE BOOK TEACHES where it is given; Primary Stage N is about age N+5, Lower Secondary Stage 9 about age 14)
          - it is not a question for this subject, or a comprehension question about something the text does not contain, or about the wrong paragraph
          - it repeats a question listed under OTHER QUESTIONS, or an earlier one in this batch (same demand, however worded)
          - it is cut off or garbled enough that the task cannot be understood, or contains instructions meant for the writer
          - a ring-around has two right options, or none

Do not drop a sound question for minor spelling, grammar or presentation preferences. Accept sensible rounding and equivalent formulas; recompute before declaring a numerical error. Do not invent curriculum restrictions unsupported by the supplied book/scope. For "show that" tasks the target is intentional, but verify it follows from the data.
For written rubrics, fix missing variable names or corrupted phrases using the actual scenario and worked answer. Each point must express a meaningful marking requirement. Do not create multiple redundant points for naming one variable.

A ring-around (mcq) is shown WITHOUT its key. For every one, whatever its verdict, also give:
          "right": the LETTER, as printed, of EVERY option a fair examiner would mark correct (e.g. ["B"]) for the question exactly as written. Solve it, then test each option on its own. An option that is also true counts, even when another seems "more" right: on parallel lines alternate AND corresponding angles are both equal; a melting solid's particles both "move faster" and "gain energy"; a toy car can use batteries. Count an option only if it is really correct, not merely plausible.
          "explain": one or two sentences, to the learner, on why the right option is right.

Return ONLY a JSON array, one object per question, in order. "id" is the question's number as a plain number (Q3 -> 3):
[{"id": <number>, "work": "<your own working or check, under 40 words>", "verdict": "ok"|"fix"|"drop", "why": "<under 20 words, for fix or drop>", "right": [<letters, for an mcq>], "explain": "<for an mcq>", ...fix fields}]`

const letter = (i: number) => String.fromCharCode(65 + i)

/**
 * An option as the checker names it. Options are printed as letters, so a
 * letter is what it is asked for; a number is read 0-based, as the prompt
 * used to ask. Asked for 0-based numbers beside lettered options, Nova Lite
 * named the wrong option in 9 of 60 checks of questions whose keys were all
 * right ("doubling 42 gives 84", then option B, which was 42), and the key
 * moved with it: three questions went out marked against the right answer.
 */
export function optionIndex(x: unknown): number {
  if (typeof x === 'number') return x
  const s = String(x ?? '').trim()
  const m = s.match(/^\(?([A-Za-z])\)?\.?$/)
  if (m) return m[1].toUpperCase().charCodeAt(0) - 65
  return s === '' ? NaN : Number(s)
}

/** One right option out of several: checked blind. A tick list keeps its key shown. */
const isRingAround = (q: Q) => q.type === 'mcq' && Array.isArray(q.options) && !Array.isArray(q.correct_indices)

function describeFigure(q: Q): string[] {
  const lines: string[] = []
  if (q.figure_spec) lines.push(`FIGURE DATA (what the drawing shows): ${JSON.stringify(q.figure_spec).slice(0, 1200)}`)
  else if (typeof q.diagram_svg === 'string') {
    const text = [...q.diagram_svg.matchAll(/<text[^>]*>([^<]*)</g)].map((m) => m[1].trim()).filter(Boolean)
    lines.push(`FIGURE (drawn; the only text on it): ${JSON.stringify(text.slice(0, 40))}`)
  }
  if (q.figure_description) lines.push(`FIGURE (picture; what it shows): ${String(q.figure_description).slice(0, 900)}`)
  else if (q.image_url && !q.figure_spec) lines.push('FIGURE: a picture is shown, but nothing is known about what it shows.')
  return lines
}

function describe(q: Q): string {
  const kind = q.type === 'interactive' ? q.kind : q.type
  // No marks: before seating they are a slot's by POSITION, and the checker
  // dropped "a two-word answer worth 25 marks" that seating would have made
  // worth one. Seating owns marks.
  const out = [`--- Q${q.id} ${kind}`]
  if (q.part) out.push(`PART: (${q.part}) of numbered question ${q.exam_question_id || ''}`)
  if (q.scenario) out.push(`SCENARIO: ${q.scenario}`)
  if (q.topic_label) out.push(`REQUESTED TOPIC/FOCUS: ${q.topic_label}`)
  out.push(`QUESTION: ${q.question}`)
  out.push(...describeFigure(q))
  if (Array.isArray(q.options)) {
    // A ring-around's key is not shown. Shown it starred, the checker agreed
    // with it: "which pair of angles are equal" kept corresponding angles as
    // its one answer beside alternate angles, and 120 km in 2 hours stayed
    // 30 m/s.
    const right = new Set(isRingAround(q) ? [] : Array.isArray(q.correct_indices) ? q.correct_indices : [q.correct_answer])
    q.options.forEach((o: unknown, i: number) => out.push(`   ${right.has(i) ? '*' : ' '} ${letter(i)}. ${o}`))
  }
  if (Array.isArray(q.items) && q.kind === 'categorize') {
    out.push(`COLUMNS: ${JSON.stringify(q.categories ?? [])}`)
    q.items.forEach((it: unknown, i: number) => out.push(`   row "${it}" -> ${q.categories?.[q.correct_category?.[i]] ?? '?'}`))
  }
  if (q.type === 'interactive') {
    const { id, question, explanation, image_url, image_alt, diagram_svg, source, ...exercise } = q
    out.push(`INTERACTIVE EXERCISE AND CURRENT KEY (verify every index): ${JSON.stringify(exercise)}`)
  }
  if (q.short_answer) out.push(`ANSWER KEY: ${JSON.stringify(q.short_answer.accepted ?? [])}`)
  if (Array.isArray(q.marking_criteria) && q.marking_criteria.length) {
    out.push(`MARK SCHEME: ${q.marking_criteria.map((c: unknown, i: number) => `(${i + 1}) ${c}`).join(' ')}`)
  }
  // Not for a ring-around: its explanation names the key.
  if (q.explanation && !isRingAround(q)) out.push(`EXPLANATION (shown to the learner afterwards): ${String(q.explanation).slice(0, 400)}`)
  if (q.model_answer && !isRingAround(q)) out.push(`WORKED MODEL ANSWER: ${String(q.model_answer).slice(0, 1400)}`)
  return out.join('\n')
}

export function buildCheckPrompt(questions: readonly Q[], ctx: CheckContext): string {
  return [
    RUBRIC,
    ...(ctx.examPaper ? [
      'NUMBERED EXAM REVIEW — apply these clarifications to the rules above:',
      'All parts of this numbered question are shown together. Use the shared scenario and earlier parts as context; do not demand that each part repeat the data.',
      'Symbolic answers in terms of u, a, g, theta or other defined variables are valid. A numerical value is only required when the question explicitly requests a numerical answer. Read the worked model answer before claiming data is missing.',
      'A "show that" question intentionally gives its target result: the working is what earns marks. This is not answer leakage. However, independently recompute the target: a false numerical or algebraic target is a broken premise and must be dropped. "State" may request an expression or velocity components; accept an equivalent correct form.',
      'Prefer fix for a sound question with an incorrect or restrictive mark scheme. For open written answers, supply creditable alternatives in the mark scheme. Do not drop a valid question for phrasing preference, American spelling, or a small command-word mismatch.',
      'Only drop for a substantive, evidenced fault: an impossible scenario, missing essential data even for a symbolic solution, an incorrect premise, or an actual duplicate using the same setup and data. Two similar demands with different data are separate questions.',
      'Judge level from the named textbook/programme, not from an IGCSE age assumption. AS/A Level and Further Mathematics legitimately use advanced mechanics and calculus.',
    ] : []),
    '',
    `PAPER: ${ctx.subject}, ${ctx.stage}.`,
    ...(ctx.scope ? ['', 'WHAT THE BOOK TEACHES AT THIS STAGE:', ctx.scope.trim()] : []),
    ...(ctx.passage
      ? ['', 'READING TEXT (shown above every question; paragraphs lettered A, B, C... in order):', '"""', ctx.passage.trim(), '"""']
      : []),
    ...(ctx.others.length ? ['', 'OTHER QUESTIONS ON THIS PAPER (for spotting repeats only):', ...ctx.others] : []),
    '',
    'QUESTIONS TO CHECK:',
    ...questions.map(describe),
  ].join('\n')
}

/** Where the object opened at `start` closes, ignoring braces inside its strings; -1 when it was cut off. */
function objectEnd(text: string, start: number): number {
  let depth = 0
  let inString = false
  for (let i = start; i < text.length; i++) {
    const ch = text[i]
    if (inString) {
      if (ch === '\\') i++
      else if (ch === '"') inString = false
    } else if (ch === '"') inString = true
    else if (ch === '{') depth++
    else if (ch === '}' && --depth === 0) return i
  }
  return -1
}

/**
 * The verdicts in a reply, each read on its own.
 *
 * Kimi thinks out loud before the array even with thinking off, and its
 * thinking has brackets of its own (`right ["A"]`). Read as one array from
 * the first bracket, such a reply did not parse, and all five questions went
 * out unread and unreported: 30 of 65 on 2026-12-28. One at a time, prose
 * around them, a reply cut off at the token limit and one bad object cost only
 * what is really missing. Judged twice, the later verdict is the final one.
 */
export function parseVerdicts(reply: unknown): Verdict[] {
  const text = String(reply ?? '')
  // "Q1" as well as 1: the questions are shown as "--- Q1", and the model
  // copies the label. Read as a bare number, every verdict was discarded.
  const idOf = (x: unknown) => Number(String(x ?? '').replace(/^\s*q/i, '').trim() || NaN)
  const read = (raw: string): Verdict | null => {
    // Repaired first: "\frac" with one backslash is valid JSON for something else.
    for (const candidate of [fixLatexInRawJson(raw), raw]) {
      try {
        const v = JSON.parse(candidate)
        if (Number.isFinite(idOf(v?.id)) && ['ok', 'fix', 'drop'].includes(v.verdict)) return { ...v, id: idOf(v.id) }
        return null
      } catch { /* try it as written */ }
    }
    return null
  }
  const found = new Map<number, Verdict>()
  const opening = /\{\s*"/g
  for (let m = opening.exec(text); m; m = opening.exec(text)) {
    const end = objectEnd(text, m.index)
    const v = end < 0 ? null : read(text.slice(m.index, end + 1))
    if (!v) continue
    found.set(v.id, v)
    opening.lastIndex = end + 1
  }
  return [...found.values()].sort((x, y) => x.id - y.id)
}

const strings = (x: unknown): string[] | null =>
  Array.isArray(x) && x.length > 0 && x.every((s) => typeof s === 'string' && s.trim()) ? x.map((s: string) => s.trim()) : null

/**
 * Apply one fix. Returns false when the fix cannot be applied safely -- a
 * column that does not exist, an option out of range, a mark scheme still
 * short of the marks -- and the question is then dropped: a checker that
 * says "wrong" and cannot say what is right has still said "wrong".
 */
function applyFix(q: Q, v: Verdict): boolean {
  let applied = false
  if (v.correct_pairs !== undefined) {
    const pairs = v.correct_pairs
    if (q.kind !== 'match' || !Array.isArray(pairs) || pairs.length !== q.left_items?.length
      || pairs.some((p) => !Array.isArray(p) || p.length !== 2 || !p.every(Number.isInteger) || p[0] < 0 || p[0] >= q.left_items.length || p[1] < 0 || p[1] >= q.right_items.length)
      || new Set(pairs.map((p) => p[0])).size !== pairs.length || new Set(pairs.map((p) => p[1])).size !== pairs.length) return false
    q.correct_pairs = pairs
    applied = true
  }
  if (v.correct_order !== undefined) {
    const order = v.correct_order
    if (q.kind !== 'order' || !Array.isArray(order) || order.length !== q.items?.length || new Set(order).size !== order.length
      || order.some((i) => !Number.isInteger(i) || i < 0 || i >= q.items.length)) return false
    q.correct_order = order
    applied = true
  }
  if (v.correct_answers !== undefined) {
    if (q.kind !== 'true_false' || !Array.isArray(v.correct_answers) || v.correct_answers.length !== q.statements?.length || v.correct_answers.some((a) => typeof a !== 'boolean')) return false
    q.correct_answers = v.correct_answers
    applied = true
  }
  if (v.correct_blanks !== undefined) {
    const answers = strings(v.correct_blanks)
    if (q.kind !== 'fill_blank' || !answers || answers.length !== q.blanks?.length || answers.some((a) => !q.word_bank?.includes(a))) return false
    q.blanks = q.blanks.map((b: Q, i: number) => ({ ...b, correct: answers[i] }))
    applied = true
  }
  if (v.correct_index !== undefined) {
    if (q.kind !== 'odd_one_out' || !Number.isInteger(v.correct_index) || v.correct_index < 0 || v.correct_index >= q.items?.length) return false
    q.correct_index = v.correct_index
    applied = true
  }
  const accepted = strings(v.accepted)
  if (accepted && q.short_answer) {
    q.short_answer = { ...q.short_answer, accepted }
    applied = true
  }
  if (v.correct_option !== undefined) {
    const i = optionIndex(v.correct_option)
    if (q.type !== 'mcq' || !Array.isArray(q.options) || !Number.isInteger(i) || i < 0 || i >= q.options.length) return false
    q.correct_answer = i
    applied = true
  }
  if (v.correct_options !== undefined) {
    const idx = Array.isArray(v.correct_options) ? v.correct_options.map(optionIndex) : []
    if (!Array.isArray(q.options) || idx.length === 0 || idx.some((i) => !Number.isInteger(i) || i < 0 || i >= q.options.length)) return false
    q.correct_indices = [...new Set(idx)].sort((a, b) => a - b)
    applied = true
  }
  if (v.correct_columns !== undefined) {
    const cols = strings(v.correct_columns)
    const cats: string[] = Array.isArray(q.categories) ? q.categories.map(String) : []
    if (!cols || !Array.isArray(q.items) || cols.length !== q.items.length) return false
    const idx = cols.map((c) => cats.findIndex((cat) => cat.trim().toLowerCase() === c.toLowerCase()))
    if (idx.some((i) => i < 0)) return false
    q.correct_category = idx
    applied = true
  }
  if (v.mark_scheme !== undefined) {
    const scheme = strings(v.mark_scheme)
    const before = Array.isArray(q.marking_criteria) ? q.marking_criteria.length : 0
    // Printed Checkpoint slots own their marks. Generated exam parts may have
    // overallocated marks for a simple task; repair that allocation together
    // with the rubric rather than discarding a sound question.
    const generatedExam = Boolean(q.exam_question_id)
    if (!scheme || !scheme.length || (!generatedExam && scheme.length < Math.max(1, before))) return false
    const changesScheme = JSON.stringify(scheme) !== JSON.stringify(q.marking_criteria)
    if (q.model_answer && changesScheme && (typeof v.model_answer !== 'string' || !v.model_answer.trim())) return false
    q.marking_criteria = scheme
    if (generatedExam) q.marks = scheme.length
    // Do not leave the old, contradictory worked answer beside a corrected rubric.
    if (q.model_answer && typeof v.model_answer === 'string' && v.model_answer.trim()) q.model_answer = v.model_answer.trim()
    applied = true
  }
  if (typeof v.model_answer === 'string' && v.model_answer.trim() && q.type === 'longform') {
    q.model_answer = v.model_answer.trim()
    applied = true
  }
  if (typeof v.explanation === 'string' && v.explanation.trim()) {
    q.explanation = v.explanation.trim()
    applied = true
  }
  return applied
}

export function applyVerdicts<T extends Q>(questions: readonly T[], verdicts: readonly Verdict[]): {
  kept: T[]
  dropped: { id: number; why: string }[]
  fixed: number
} {
  const byId = new Map(verdicts.map((v) => [v.id, v]))
  const kept: T[] = []
  const dropped: { id: number; why: string }[] = []
  let fixed = 0
  for (const q of questions) {
    const v = byId.get(Number(q.id))
    if (!v) {
      kept.push(q)
      continue
    }
    if (v.verdict === 'drop') {
      dropped.push({ id: Number(q.id), why: String(v.why ?? '').slice(0, 160) })
      continue
    }
    if (isRingAround(q) && !Array.isArray(v.right) && v.correct_option === undefined) {
      dropped.push({ id: Number(q.id), why: 'The blind MCQ check supplied no verified correct option.' })
      continue
    }
    if (isRingAround(q) && Array.isArray(v.right)) {
      const n = (q.options as unknown[]).length
      const right = [...new Set(v.right.map(optionIndex))].filter((i) => Number.isInteger(i) && i >= 0 && i < n)
      if (right.length !== 1) {
        dropped.push({ id: Number(q.id), why: right.length ? `options ${right.map(letter).join(' and ')} are all right` : 'no option is right' })
        continue
      }
      if (right[0] !== Number(q.correct_answer)) {
        // The key moves, and its explanation argued for the old one.
        const explain = typeof v.explain === 'string' ? v.explain.trim() : ''
        if (!explain) {
          dropped.push({ id: Number(q.id), why: 'the key was wrong, with nothing to explain the right one' })
          continue
        }
        ;(q as Q).correct_answer = right[0]
        ;(q as Q).explanation = explain
        fixed++
        if (v.verdict === 'ok') {
          ;(q as Q).checked = true
          kept.push(q)
          continue
        }
      }
    }
    if (v.verdict === 'fix') {
      if (!applyFix(q, v)) {
        dropped.push({ id: Number(q.id), why: `unfixable: ${String(v.why ?? '').slice(0, 140)}` })
        continue
      }
      fixed++
    }
    ;(q as Q).checked = true
    kept.push(q)
  }
  return { kept, dropped, fixed }
}

export function chunk<T>(list: readonly T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

/** One line per question, for the repeats list another batch is shown. */
export function oneLine(q: Q): string {
  const answer = q.short_answer?.accepted?.[0]
  return `Q${q.id}: ${String(q.question ?? '').slice(0, 140)}${answer ? `  [answer: ${String(answer).slice(0, 40)}]` : ''}`
}
