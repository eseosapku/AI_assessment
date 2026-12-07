'use client'

import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { aboutLine, type RackChapter, type RackSection } from '@/lib/studylab/rack'
import { chapterStateWord, chapterTileLabel, lastQuizLabel, noteLines, stageOf } from './model'
import { TileBody } from './Tile'
import { Path } from './Path'
import { Sheet } from './Sheet'

/**
 * A chapter, up close on the same wall, as the demo draws it: on the left its
 * tile and name on a glazed card, then a pinned note of what Kana will teach,
 * and the bucket and paint pots on the plank; on the right its sections as
 * plates on an oak-framed board, with Kana's ticket at the foot.
 */
export function GapChapter({
  chapter,
  subject,
  selected,
  cheer,
  busy,
  onSelect,
  onTeach,
  onQuiz,
}: {
  chapter: RackChapter
  subject: string
  selected: RackSection | null
  cheer: { name: string; next: RackSection | null; key: string } | null
  busy: boolean
  onSelect: (s: RackSection) => void
  onTeach: () => void
  onQuiz: (count?: number) => void
}) {
  const about = aboutLine(chapter)
  const label = chapterTileLabel(chapter)
  const when = lastQuizLabel(chapter)
  const state = chapterStateWord(chapter)
  const note = noteLines(chapter, selected)
  // Kana stands on the selected plate; with the whole chapter judged, on the first.
  const standOn = selected ?? chapter.sections[0] ?? null
  // A gap just fixed is mended from the stage of its lowest score.
  const mended = cheer ? chapter.sections.find((s) => s.key === cheer.key) ?? null : null
  const mendFrom = mended ? stageOf(chapter.wholeChapter ? chapter.wholeChapter.lowest : mended.lowest) : null

  return (
    <div className="gm-chapw">
      <i className="gm-chplank" aria-hidden="true" />
      <div className="gm-chap">
        <div className="gm-col">
          <Link href="/studylab/gap-map" className="gm-back"><ArrowLeft aria-hidden="true" />Gap Maps</Link>
          <div className="gm-info">
            <span className="gm-pic">
              <span className={`gm-lift s-${chapter.state}`}>
                <TileBody chapter={chapter} subject={subject} state={chapter.state} />
                {label && <span className={`gm-lab ${label.tone}`}>{label.text}</span>}
              </span>
            </span>
            <div className="gm-info-t">
              <h2>{chapter.name}</h2>
              {about && <p>{about}</p>}
              <div className="gm-facts">
                <span className="sb">{subject}</span>
                {when && <span>{when}</span>}
                {state && <b className={`t-${state.tone}`}>{state.text}</b>}
              </div>
            </div>
          </div>
          <aside className="gm-note" aria-live="polite">
            <div className="nk">What I&apos;ll teach you</div>
            <h3>{note.heading}</h3>
            <ul>{note.lines.map((l) => <li key={l}>{l}</li>)}</ul>
          </aside>
          <div className="gm-props" aria-hidden="true"><i className="gm-bucket" /><i className="gm-jars" /></div>
        </div>
        <div className="gm-mid">
          <div className="gm-bed">
            <Path
              chapter={chapter}
              selected={selected}
              standOn={standOn}
              mendKey={cheer?.key ?? null}
              mendFrom={mendFrom}
              celebrating={!!cheer}
              onSelect={onSelect}
            />
            <Sheet chapter={chapter} section={selected} cheer={cheer} busy={busy} onTeach={onTeach} onQuiz={onQuiz} note={note.lines} />
          </div>
        </div>
      </div>
    </div>
  )
}
