'use client'

import { BookOpen } from 'lucide-react'

/** The ways in, along the top of Practice. Task 7 fills the four after the syllabus. */
export const WAYS = [
  ['syllabus', 'From my syllabus'],
  ['type', 'Type a topic'],
  ['notes', 'Notes or PDF'],
  ['past', 'Past papers'],
  ['class', 'Class work'],
] as const
export type Way = (typeof WAYS)[number][0]

/** One way in, as a tab. */
export function Tab({ k, way, onSelect, ...rest }: { k: Way; way: Way; onSelect: (k: Way) => void; 'data-tour'?: string }) {
  return (
    <button
      id={`pb-tab-${k}`}
      type="button"
      role="tab"
      className="pb-way"
      aria-selected={way === k}
      aria-controls={`pb-panel-${k}`}
      tabIndex={way === k ? 0 : -1}
      onClick={() => onSelect(k)}
      {...rest}
    >
      {WAYS.find(([x]) => x === k)?.[1]}
    </button>
  )
}

/** The ways that open in the next step: a plain note and the way back to the syllabus. */
export function SoonPanels({ way, onSyllabus }: { way: Way; onSyllabus: () => void }) {
  return (
    <>
      {WAYS.filter(([k]) => k !== 'syllabus').map(([k, name]) => (
        <div key={k} id={`pb-panel-${k}`} role="tabpanel" aria-labelledby={`pb-tab-${k}`} className="pb-soon" hidden={way !== k}>
          <div>
            <BookOpen aria-hidden="true" />
            <h2>{name} is coming next</h2>
            <p>For now, <button type="button" className="pb-lnk" onClick={onSyllabus}>From my syllabus</button> makes a quiz from your class{'’'}s books.</p>
          </div>
        </div>
      ))}
    </>
  )
}
