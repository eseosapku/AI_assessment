'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import type { RackChapter, RackSection } from '@/lib/studylab/rack'
import { sheetWords } from './model'

type Pressed = 'teach' | 'second'

/**
 * Kana's work ticket at the foot of the board: what she says about the selected
 * plate, in the demo's words, and its two buttons. They are always the same two
 * in the same places (Teach me this, then Retake or Quiz me) along the ticket's
 * foot; only which one is filled changes. On a phone the ticket also carries
 * what the note says, since the note is not shown there.
 */
export function Sheet({
  chapter,
  section,
  cheer,
  busy,
  onTeach,
  onQuiz,
  note,
}: {
  chapter: RackChapter
  section: RackSection | null
  cheer: { name: string; next: RackSection | null } | null
  busy: boolean
  onTeach: () => void
  onQuiz: (count?: number) => void
  note: string[]
}) {
  const w = sheetWords(chapter, section, cheer)
  // Building takes up to about 30 seconds: say so on the button that was pressed.
  const [pressed, setPressed] = useState<Pressed | null>(null)
  useEffect(() => {
    if (!busy) setPressed(null)
  }, [busy])
  const working = busy && pressed ? (pressed === 'teach' ? 'Building your lesson' : 'Building your quiz') : null
  const button = (which: Pressed, label: string) => (
    <button
      type="button"
      disabled={busy}
      aria-busy={busy && pressed === which ? true : undefined}
      className={`${w.primary === which ? 'gm-go' : 'gm-q'} gm-sb-${which}`}
      onClick={() => {
        setPressed(which)
        if (which === 'teach') onTeach()
        else onQuiz()
      }}
    >
      {busy && pressed === which ? (<><Loader2 className="gm-spin" aria-hidden="true" />Building…</>) : label}
    </button>
  )
  return (
    <div className="gm-sheet" role="status" aria-live="polite">
      <p key={`${w.strong}${w.after}`}>{w.before}<b>{w.strong}</b>{w.after}</p>
      <ul className="gm-tt">{note.map((l) => <li key={l}>{l}</li>)}</ul>
      {working && <span className="sr-only">{working}. This can take up to half a minute.</span>}
      <div className="gm-sheet-a">
        {button('teach', 'Teach me this')}
        {button('second', w.second === 'retake' ? 'Retake' : 'Quiz me')}
      </div>
    </div>
  )
}
