'use client'

/** The ways in, along the top of Practice. */
export const WAYS = [
  ['syllabus', 'From my syllabus'],
  ['type', 'Type a topic'],
  ['notes', 'Notes or PDF'],
  ['past', 'Past papers'],
  ['class', 'Class work'],
] as const
export type Way = (typeof WAYS)[number][0]

/**
 * One way in, as a tab. While a quiz is being written the other ways can't be
 * opened (`locked`): the paper being written stays in view, and nothing the
 * student does there drops the run.
 */
export function Tab({ k, way, onSelect, locked = false, badge, ...rest }: {
  k: Way
  way: Way
  onSelect: (k: Way) => void
  locked?: boolean
  /** A small count after the name: class work still to do. On a laptop only the number shows; the words stay for screen readers. */
  badge?: { n: number; words: string }
  'data-tour'?: string
}) {
  const off = locked && way !== k
  return (
    <button
      id={`pb-tab-${k}`}
      type="button"
      role="tab"
      className="pb-way"
      aria-selected={way === k}
      aria-controls={`pb-panel-${k}`}
      aria-disabled={off || undefined}
      tabIndex={way === k ? 0 : -1}
      onClick={() => { if (!off) onSelect(k) }}
      {...rest}
    >
      {WAYS.find(([x]) => x === k)?.[1]}
      {badge && <span className="pb-badge"><span className="sr-only">: </span>{badge.n}<span className="pb-badge-w"> {badge.words}</span></span>}
    </button>
  )
}
