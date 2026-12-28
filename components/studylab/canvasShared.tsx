'use client'

import { createContext } from 'react'
import { Handle, Position } from '@xyflow/react'
import Latex from 'react-latex-next'
import type { LucideIcon } from 'lucide-react'
import type { StudyNodeData } from '@/lib/studylab/types'
import { toDollarMath } from '@/lib/studylab/mathText'
import { splitGlossary } from '@/lib/studylab/glossary'
import { splitCode } from '@/lib/code-lines'
import { GlossaryTerm } from './GlossaryTerm'

// Shared canvas primitives used by both the static node renderers (canvasNodes)
// and the interactive RunnableCodeCard. Lives in its own module so those two
// files don't form an import cycle.

export interface CanvasCallbacks {
  onToggleGroup: (groupId: string) => void
  onNodeDataChange: (id: string, patch: Partial<StudyNodeData>) => void
  onDeleteNode: (id: string) => void
  onAskTutor: (id: string) => void
  onNodeResize: (id: string, dims: { x: number; y: number; width: number; height: number }) => void
}

export const CanvasContext = createContext<CanvasCallbacks>({
  onToggleGroup: () => {},
  onNodeDataChange: () => {},
  onDeleteNode: () => {},
  onAskTutor: () => {},
  onNodeResize: () => {},
})

// Render markdown emphasis: **bold** and *key term* (highlighted). Input is HTML-
// escaped first, then only our own tags are added — no injection surface.
function mdEmphasis(s: string): string {
  const esc = s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return esc
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*\n]+)\*/g, '<strong class="text-ss-accent">$1</strong>')
}

/** A table pipe or a line break inside a $…$ span: not an inline formula. */
const NOT_MATH = /[|\n]/

// Renders model card text: $…$ segments as KaTeX math, the rest as markdown
// emphasis, and [[term|definition]] marks as tap-to-define terms. Coerces
// non-strings (the model occasionally sends a number/object).
export function SafeLatex({ children }: { children?: unknown }) {
  if (children == null) return null
  const raw = typeof children === 'string' ? children : String(children)
  if (!raw) return null
  // A program in the text keeps its lines and indents, and skips the emphasis and
  // maths below: drawn as prose it ran onto one line, and "2 * 3 * Rate" put
  // "3" in a highlight. Only two or more lines of real code count (lib/code-lines).
  const segments = raw.includes('\n') ? splitCode(raw) : null
  if (segments?.some((segment) => segment.kind === 'code')) {
    return (
      <>
        {segments.map((segment, i) =>
          segment.kind === 'code' ? (
            <span key={i} translate="no" className="my-2 block whitespace-pre-wrap rounded-xl bg-ss-ink p-2.5 text-left font-mono text-[12px] font-normal leading-relaxed text-ss-panel">
              {segment.text}
            </span>
          ) : (
            <span key={i} className="block">
              <SafeLatex>{segment.text}</SafeLatex>
            </span>
          ),
        )}
      </>
    )
  }
  const parts = splitGlossary(raw)
  if (parts.length === 1 && parts[0].kind === 'text') return <LatexText text={parts[0].text} />
  return (
    <>
      {parts.map((part, i) => {
        // A full stop after a term wrapped onto a line of its own.
        const before = parts[i - 1]
        if (part.kind === 'text') return <LatexText key={i} text={before && before.kind !== 'text' ? part.text.replace(TRAILING_PUNCT, '') : part.text} />
        const after = parts[i + 1]
        const tail = after?.kind === 'text' ? (after.text.match(TRAILING_PUNCT)?.[0] ?? '') : ''
        const term = (
          <GlossaryTerm
            key={i}
            label={part.term}
            term={<LatexText text={part.term} />}
            definition={<LatexText text={part.definition} />}
          />
        )
        return tail ? <span key={i} style={{ whiteSpace: 'nowrap' }}><span style={{ whiteSpace: 'normal' }}>{term}</span>{tail}</span> : term
      })}
    </>
  )
}

/**
 * A formula between dollars: tight against them, and the closing one not before a
 * digit, as TeX renderers rule it. "$1,200. After taxes your net is $950" is two
 * prices, and it set a whole sentence in maths italics. Spaced out, it needs a
 * maths sign inside to count: "$ x^2 $".
 */
const INLINE_MATH = /(\$(?=\S)[^$]+?(?<=\S)\$(?!\d)|\$\s[^$]*[=^_\+][^$]*\s\$(?!\d))/g

const HTML_TAG = /<\/?(?:p|br|b|i|u|em|strong|span|div|ul|ol|li|sup|sub|small|code|a|h[1-6])(?:\s[^<>]*)?\/?>/gi

/**
 * Model text now and then carries HTML tags. They are escaped on the way out,
 * so they showed as typed. Drop the known ones, with a break for the block
 * kinds; a bare "<" in maths ("x < 3") is not a tag and stays.
 */
export function stripHtmlTags(s: string): string {
  return s.replace(/<(?:br\s*\/?|\/p|\/li|\/div|\/h[1-6])>/gi, ' ').replace(HTML_TAG, '')
}

function isMathPart(p: string): boolean {
  return p.length > 2 && p.startsWith('$') && p.endsWith('$') && !NOT_MATH.test(p)
}

/** Full stops and the like that belong to the formula before them. */
const TRAILING_PUNCT = /^[.,;:!?)\]]+/

/** A formula this long needs to break at its equals signs on a phone, full stop or not. */
const LONG_MATH = 20

/** The punctuation goes inside the formula's last piece, so a long one can break without dropping its full stop. */
const withTail = (math: string, tail: string) => `${math.slice(0, -1)}\\text{${tail}}$`

function LatexText({ text: raw }: { text: string }) {
  if (!raw) return null
  const text = toDollarMath(stripHtmlTags(raw))
  // Bold around a formula: the marks would be split apart below and show as they are.
  // Every bold run is matched in turn, or the words between two of them pair up instead.
  const bold = text.split(/(\*\*[^*]+\*\*)/g)
  if (bold.some((run, i) => i % 2 === 1 && run.includes('$'))) {
    return <>{bold.map((run, i) => (i % 2 === 1 ? <strong key={i}><LatexText text={run.slice(2, -2)} /></strong> : <LatexText key={i} text={run} />))}</>
  }
  const parts = text.split(INLINE_MATH)
  return (
    <>
      {parts.map((p0, i) => {
        // Punctuation straight after a formula stays on its line: it wrapped alone.
        const prevMath = i > 0 && isMathPart(parts[i - 1])
        const p = prevMath ? p0.replace(TRAILING_PUNCT, '') : p0
        const tail = isMathPart(p0) ? (parts[i + 1]?.match(TRAILING_PUNCT)?.[0] ?? '') : ''
        // A `$` is a currency symbol far more often than it is a delimiter. A
        // transcribed homework table reading "Initial Cost ($) | 200,000" put
        // everything from that bracket to the next dollar into maths mode, and
        // the whole table came out as one run of italics. A span carrying a
        // table pipe or a line break is not an inline formula.
        if (isMathPart(p)) {
          try {
            return tail ? (p.length > LONG_MATH && !p.startsWith('$$') ? <Latex key={i}>{withTail(p, tail)}</Latex> : <span key={i} style={{ whiteSpace: 'nowrap' }}><Latex>{p}</Latex>{tail}</span>) : <Latex key={i}>{p}</Latex>
          } catch {
            return <span key={i}>{p}{tail}</span>
          }
        }
        return p ? <span key={i} dangerouslySetInnerHTML={{ __html: mdEmphasis(p) }} /> : null
      })}
    </>
  )
}

export const handleClass = '!w-2 !h-2 !bg-[#0E8FD1]/70 !border-0'

// Per-kind tone for node header icon chips, in the dashboard's token language.
export type NodeTone = 'cyan' | 'amber' | 'green' | 'violet' | 'red'
const NODE_TONE: Record<NodeTone, { chip: string; icon: string }> = {
  cyan: { chip: 'bg-[color:var(--ss-accent)]/12', icon: 'text-ss-accent' },
  amber: { chip: 'bg-[color:var(--ss-warn)]/15', icon: 'text-ss-warn' },
  green: { chip: 'bg-[color:var(--ss-good)]/15', icon: 'text-ss-good' },
  violet: { chip: 'bg-violet-500/12', icon: 'text-violet-500' },
  red: { chip: 'bg-[color:var(--ss-bad)]/15', icon: 'text-ss-bad' },
}

// Unified card header: a tone-coded icon chip + bold title. Used by every
// lesson-card node so they read as one consistent system.
export function NodeHeader({ icon: Icon, title, tone = 'cyan' }: { icon: LucideIcon; title?: string; tone?: NodeTone }) {
  const t = NODE_TONE[tone]
  return (
    <div className="flex items-center gap-2.5 px-4 pt-4">
      <div className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl ${t.chip}`}>
        <Icon className={`h-[18px] w-[18px] ${t.icon}`} strokeWidth={2} />
      </div>
      <h3 className="text-[14.5px] font-extrabold leading-tight text-ss-ink"><SafeLatex>{title}</SafeLatex></h3>
    </div>
  )
}

export function CardFrame({
  children,
  accent = 'blue',
  borderColor,
}: {
  children: React.ReactNode
  accent?: 'blue' | 'orange' | 'violet'
  /** A result tone for the whole card (the check bar's), drawn 2px. */
  borderColor?: string
}) {
  const ring =
    accent === 'orange'
      ? 'border-[color:var(--ss-warn)]/35 dark:border-[color:var(--ss-warn)]/30'
      : accent === 'violet'
        ? 'border-violet-200 dark:border-violet-900/40'
        : 'border-ss-line'
  return (
    <div
      className={`sl-node-enter w-[300px] rounded-2xl bg-ss-panel ${borderColor ? 'border-2 transition-colors duration-200 motion-reduce:transition-none' : `border ${ring}`} shadow-[0_10px_34px_-14px_rgba(20,60,90,0.32)] overflow-hidden`}
      style={borderColor ? { borderColor } : undefined}
    >
      <Handle type="target" position={Position.Left} className={handleClass} />
      {children}
      <Handle type="source" position={Position.Right} className={handleClass} />
    </div>
  )
}
