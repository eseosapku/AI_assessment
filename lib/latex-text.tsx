import Latex from 'react-latex-next'
import 'katex/dist/katex.min.css'
import { needsSpeechHint, speakSymbols } from './speech-symbols'
import { hasCurrency, protectCurrency } from './currency-math'
import { mathText, seatPowers } from './math-text'

/**
 * Wrap only math fragments in $...$, not whole prose paragraphs.
 * Previously, any `^` or `_` caused the entire string to be treated as math,
 * which makes KaTeX ignore spaces ("This question" → "Thisquestion").
 */
export function wrapInlineMath(value: unknown): string {
  const text = mathText(value)
  if (!text) return ''
  if (text.includes('$') || text.includes('\\(') || text.includes('\\[')) return text

  const hasLatexCommand = /\\[a-zA-Z]/.test(text)
  const wordCount = text.split(/\s+/).filter(Boolean).length

  // Short pure-math fragments (e.g. "\frac{1}{2}") — wrap the whole string.
  if (hasLatexCommand && wordCount <= 3) {
    return `$${text}$`
  }

  // Names from code are set aside first. CHECK_RECORDS was read as maths and
  // drawn as CHECK with a subscript R, then "ECORDS" in italics.
  const names: string[] = []
  const guarded = text.replace(CODE_NAME, (token) => {
    if (!isCodeName(token)) return token
    names.push(token)
    return NAME_MARK + String.fromCharCode(0xe100 + names.length - 1)
  })

  // Within prose, wrap isolated math tokens only.
  const wrapped = guarded.replace(
    /\\[a-zA-Z]+(?:\{[^{}]*\})*(?:\{[^{}]*\})*|\([^)]{1,50}\)\^[{]?[0-9a-zA-Z+\-]+[}]?|\b[A-Za-z0-9]+(?:\^|_)[{]?[0-9a-zA-Z+\-]+[}]?/g,
    (match) => `$${match}$`,
  )
  return names.length
    ? wrapped.replace(/([-])/g, (_m, c: string) => names[c.charCodeAt(0) - 0xe100])
    : wrapped
}

/** snake_case and SCREAMING_SNAKE words: READ_RECORD, total_count, x_1, H_2O. */
const CODE_NAME = /\b[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+\b/g
/** Private-use characters stand in for a set-aside name; nothing typed uses them. */
const NAME_MARK = ''

/**
 * A name, not a subscript: some part after an underscore has two or more
 * letters. V_R, x_1 and H_2O stay maths; READ_RECORD and total_count do not.
 * (KaTeX subscripts one character anyway, so v_max was never drawn right.)
 */
function isCodeName(token: string): boolean {
  return token.split('_').slice(1).some((part) => (part.match(/[A-Za-z]/g) ?? []).length >= 2)
}

/**
 * Renders question text, with a spoken form for assistive technology.
 *
 * Symbols sitting in ordinary prose — ÷, ≥, √, °, ² — are announced
 * inconsistently or skipped entirely, which is what made maths questions
 * meaningless to the visually impaired tester. When any are present the
 * notation is hidden from screen readers and an equivalent sentence is
 * supplied instead, so sighted readers keep the symbols and everyone else
 * hears "12 divided by 4".
 *
 * Text with no such symbols renders exactly as before.
 */
/**
 * Delimiters for text that has money in it: everything but the single "$",
 * which is left to mean dollars. See `lib/currency-math.ts`.
 */
const NO_SINGLE_DOLLAR = [
  { left: '$$', right: '$$', display: true },
  { left: '\\(', right: '\\)', display: false },
  { left: '\\[', right: '\\]', display: true },
]

export function LatexText({ children }: { children: unknown }) {
  const text = mathText(children)
  // "$50 bill after buying three items costing $12.45" was rendered as maths
  // between the two dollar signs -- run-together italics, spaces gone. With
  // money present, real maths moves to \( \) and "$" stays a dollar.
  const rendered = hasCurrency(text)
    ? <Latex delimiters={NO_SINGLE_DOLLAR}>{seatPowers(protectCurrency(text))}</Latex>
    : <Latex>{seatPowers(wrapInlineMath(text))}</Latex>

  if (!needsSpeechHint(text)) return rendered

  return (
    <>
      <span aria-hidden="true">{rendered}</span>
      <span className="sr-only">{speakSymbols(text)}</span>
    </>
  )
}
