import { asksNothing } from '@/lib/question-audit'

/**
 * Three marks the generator leaves on a finished paper.
 *
 * None of them makes a question unanswerable, so nothing above drops them, and
 * all three reached real papers:
 *
 *  1. **The same sentence twice.** "Look at the graph. During a lesson, Sam
 *     noticed that the graph shows a peak at a certain element. Look at the
 *     graph. Sam noticed that the graph shows a peak at a certain element.
 *     Write down the name of the element where the peak occurs." The scenario
 *     is pasted in twice because every part is told to begin with it and this
 *     part already had it.
 *
 *  2. **A part label inside the stem.** "Explain why earthquakes often occur
 *     near volcanoes. (b) Write down one reason why earthquakes often occur
 *     near volcanoes." The "(b)" belongs to the paper's numbering, not to the
 *     sentence, and the learner sees a stray marker mid-question.
 *
 *  3. **One figure on two unrelated questions.** A clean-up illustration
 *     appeared on question 11 and again on question 25; a mitochondrion on 12
 *     and 26. Parts of ONE question sharing a figure is correct and expected —
 *     that is how a real paper is laid out — so only a repeat that is not
 *     adjacent counts as a fault.
 */

/**
 * A stem that points at a picture.
 *
 * Mirrors `dangling-reference.ts` rather than importing it, because this asks
 * a narrower question: not "is the promise kept" but "would removing the
 * figure break this question".
 */
const PROMISES_A_FIGURE =
  new RegExp(
    [
      String.raw`\b(?:look at|study|examine|refer(?:ring|s)? to|in|from|using|shown (?:in|on))\s+(?:the|this)\s+(?:diagram|figure|image|graph|chart|photograph|illustration|map|table)\b`,
      String.raw`\b(?:diagram|figure|graph|chart|map|table)\s+(?:above|below|shown|shows?|opposite)\b`,
    ].join('|'),
    'i',
  )

export interface TidyQuestion {
  question?: unknown
  image_url?: unknown
  [key: string]: unknown
}

/**
 * Remove a sentence the stem already said.
 *
 * Compared on content words so "Sam noticed that the graph shows a peak" and
 * "During a lesson, Sam noticed that the graph shows a peak" count as the same
 * sentence. The FIRST occurrence is kept, because the scenario belongs at the
 * front.
 */
export function dropRepeatedSentences(stem: unknown): string {
  const text = String(stem ?? '').trim()
  if (!text) return ''

  // Each sentence keeps the whitespace that came before it. Rejoining with a
  // space flattened code: "... by value.\n\nPROCEDURE Double(X : INTEGER)"
  // reached the student as one line.
  const parts = text.split(/(?<=[.!?])(\s+)/)
  const pieces: { s: string; before: string }[] = []
  for (let i = 0; i < parts.length; i += 2) {
    const s = parts[i].trim()
    if (s) pieces.push({ s, before: i === 0 ? '' : parts[i - 1] })
  }
  if (pieces.length < 2) return text

  const content = (s: string) =>
    new Set(
      s.toLowerCase().replace(/[^a-z0-9 ]/g, '').split(/\s+/).filter((w) => w.length > 3),
    )

  const keptText: string[] = []
  const keptBefore: string[] = []
  const keptWords: Set<string>[] = []
  const asks = (s: string) => !asksNothing(s)

  for (const { s, before } of pieces) {
    const words = content(s)

    // Few content words ("Look at the graph.") — only a repeat word for word,
    // or two different short demands would collapse into one.
    if (words.size < 3) {
      if (keptText.some((k) => k.toLowerCase() === s.toLowerCase())) continue
      keptText.push(s)
      keptBefore.push(before)
      keptWords.push(words)
      continue
    }

    // Otherwise a sentence whose content words are all already present is the
    // same sentence said again. "Sam noticed the graph shows a peak" against
    // "During a lesson, Sam noticed the graph shows a peak" is a subset, and
    // that is precisely the shape the pasted-in scenario takes.
    //
    // Only against kept sentences that are long enough to say something: a short scene sentence
    // ("The grapes dry in the sun.", one content word) is in every later sentence that mentions
    // grapes, and the question itself was dropped as its repeat. And a question is removed only
    // as a repeat of another question -- the demand is the one sentence a stem cannot lose.
    const already = keptWords.some((k, i) => {
      if (k.size < 3) return false
      if (asks(s) && !asks(keptText[i])) return false
      const [small, large] = k.size <= words.size ? [k, words] : [words, k]
      return [...small].every((w) => large.has(w))
    })
    if (already) continue
    keptText.push(s)
    keptBefore.push(before)
    keptWords.push(words)
  }
  return keptText.map((s, i) => (i === 0 ? '' : keptBefore[i]) + s).join('')
}

/** "(b)" and "(ii)" belong to the paper's numbering, not inside a sentence. */
export function stripPartLabels(stem: unknown): string {
  return String(stem ?? '')
    // Only mid-stem: a leading "(a)" is the renderer's business, and by the
    // time this runs the stem should carry none at all.
    .replace(/(?<=[.!?])\s*\((?:[a-z]|i{1,3}|iv|v)\)\s*/gi, ' ')
    .replace(/^\s*\((?:[a-z]|i{1,3}|iv|v)\)\s*/i, '')
    // Spaces left where a label came out. Not a newline or an indent: those
    // are the layout of code, and squeezing them put a whole program on one line.
    .replace(/(?<=\S)[ \t]{2,}/g, ' ')
    .trim()
}

/**
 * Remove a figure that already appeared on an earlier, non-adjacent question.
 *
 * Adjacency is the whole test. Parts of one numbered question share a figure
 * by design; question 11 and question 25 sharing one is the generator reusing
 * an image it had already spent.
 */
export function dropRepeatedFigures<T extends TidyQuestion>(questions: readonly T[]): {
  questions: T[]
  removed: number
} {
  if (!Array.isArray(questions)) return { questions: [], removed: 0 }

  const lastSeenAt = new Map<string, number>()
  let removed = 0
  const out = questions.map((q, i) => {
    const path = String(q?.image_url ?? '').trim()
    if (!path) return q
    const previous = lastSeenAt.get(path)
    if (previous !== undefined && i - previous > 1) {
      // Unless the question needs it. "Look at the diagram" with the diagram
      // taken away is unanswerable, and a figure shown twice is merely
      // repetitive -- the third time I have removed a picture out from under
      // a stem that pointed at it, so the rule is written down here:
      //
      //   a repeated figure is a blemish; a missing one is a broken question.
      if (PROMISES_A_FIGURE.test(String(q?.question ?? ''))) {
        // Kept, so the NEXT repeat is measured from here. Leaving the old
        // position made the following part lose the figure it needed.
        lastSeenAt.set(path, i)
        return q
      }
      removed++
      const { image_url, ...rest } = q
      return rest as T
    }
    lastSeenAt.set(path, i)
    return q
  })
  return { questions: out, removed }
}

/** Every tidy-up, in the order they have to run. */
/**
 * Remove a scenario the PAPER has already set, not just the stem.
 *
 * `dropRepeatedSentences` works inside one question. This is the other axis,
 * and the papers needed it: with a reading text in front of them, the model
 * restated its opening at the top of question after question --
 *
 *   "Theo found himself drawn to the house of whispers. Write down ..."
 *   "Theo found himself drawn to the house of whispers. Explain why ..."
 *   "Elara ventured to the river, armed with a lantern. Give two ..."
 *
 * The learner already has the passage; the restatement is noise, and three
 * questions opening on the same sentence reads as a bug because it is one.
 *
 * Kept on the FIRST question that used it, and never removed when it is the
 * only sentence there -- that would leave a question with no question in it.
 */
export function dropRepeatedScenarios<T extends TidyQuestion>(questions: readonly T[]): T[] {
  if (!Array.isArray(questions) || questions.length < 3) return [...(questions ?? [])]

  const opener = (q: T): string => {
    const text = String(q?.question ?? '').trim()
    const first = text.split(/(?<=[.!?])\s+/)[0] ?? ''
    return first.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim()
  }

  const seen = new Map<string, number>()
  for (const q of questions) {
    const key = opener(q)
    if (!asksNothing(String(q?.question ?? '').split(/(?<=[.!?])\s+/)[0] || '')) continue
    // A short opener is a command ("Look at the diagram."), not a scenario.
    if (key.split(' ').length < 5) continue
    seen.set(key, (seen.get(key) ?? 0) + 1)
  }

  const overused = new Set([...seen].filter(([, n]) => n >= 3).map(([k]) => k))
  if (overused.size === 0) return [...questions]

  const used = new Set<string>()
  return questions.map((q) => {
    const key = opener(q)
    if (!overused.has(key)) return q
    if (!used.has(key)) {
      used.add(key)
      return q
    }
    // Everything after the opener, exactly as written: rejoining the rest with
    // spaces flattened any code under the scenario.
    const text = String(q?.question ?? '').trim()
    const end = /(?<=[.!?])\s+/.exec(text)
    if (!end) return q
    const rest = text.slice(end.index + end[0].length)
    if (!rest.trim()) return q
    return { ...q, question: rest }
  })
}

export function tidyPaper<T extends TidyQuestion>(questions: readonly T[]): { questions: T[]; removed: number } {
  if (!Array.isArray(questions)) return { questions: [], removed: 0 }
  const cleaned = questions.map((q) => {
    if (!q || typeof q !== 'object') return q
    const stem = typeof q.question === 'string' ? q.question : ''
    if (!stem) return q
    const next = stripPartLabels(dropRepeatedSentences(stem))
    return next && next !== stem ? { ...q, question: next } : q
  })
  return dropRepeatedFigures(dropRepeatedScenarios(cleaned))
}
