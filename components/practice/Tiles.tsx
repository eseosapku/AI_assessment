'use client'

import { forwardRef, type CSSProperties } from 'react'
import { Check } from 'lucide-react'
import { Art, TileChip } from '@/components/studylab/gapmap/Tile'
import type { FamilyName } from '@/lib/studylab/subjectFamily'
import type { CatalogChapter } from '@/lib/hooks/usePracticeCatalog'
import { toneOf } from './model'

type Tone = ReturnType<typeof toneOf>

/**
 * A chapter's tile as Gap Maps draws it, flat: its real picture (or the logo's
 * squares) on its subject's glaze, a chipped corner while it is a gap or shaky,
 * a pale face while untested. `size` in px; omit it to follow `--tg`.
 */
export function PbTile({ art, family, tone, size, flat = false }: { art: string | null; family: FamilyName; tone: Tone; size?: number; flat?: boolean }) {
  const chip = tone === 'gap' ? 'gap' : tone === 'shaky' ? 'shaky' : 'none'
  return (
    <span className={`pb-tile pb-f-${family} pb-s-${flat ? 'flat' : tone}`} style={size ? ({ '--t': `${size}px` } as CSSProperties) : undefined}>
      <span className="pb-tf">
        <Art art={art} />
        {!flat && <TileChip state={chip} className="pb-chp" />}
      </span>
    </span>
  )
}

/** The logo's four squares in a subject's colour: the mark on a subject chip. */
export function SubjectSquares() {
  return (
    <svg className="pb-sq" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <g fill="var(--pb-sa)">
        <rect x="3" y="3" width="15" height="15" rx="4.5" />
        <rect x="22" y="3" width="15" height="15" rx="4.5" fillOpacity=".45" />
        <rect x="3" y="22" width="15" height="15" rx="4.5" fillOpacity=".45" />
        <rect x="22" y="22" width="15" height="15" rx="4.5" />
      </g>
    </svg>
  )
}

/** A chapter on the grid: its picture is the button, its state word on the corner, its name under it. */
export const ChapterCard = forwardRef<HTMLButtonElement, {
  chapter: CatalogChapter
  family: FamilyName
  pressed: boolean
  open: boolean
  /** "Whole chapter", "2 of 4 parts": shown under the name once it is on the paper. */
  partsText: string
  /** Search results say which subject a chapter is in. */
  kicker?: string
  onPick: (el: HTMLElement) => void
}>(function ChapterCard({ chapter, family, pressed, open, partsText, kicker, onPick }, ref) {
  const tone = toneOf(chapter)
  const label = chapter.label && chapter.label.tone !== 'solid' ? chapter.label : null
  return (
    <button
      ref={ref}
      type="button"
      className={`pb-tc pb-f-${family}${open ? ' pb-open' : ''}`}
      aria-pressed={pressed}
      aria-expanded={pressed ? open : undefined}
      aria-label={`${chapter.name}${chapter.label ? `, ${chapter.label.text}` : ''}${pressed ? `, on your paper, ${partsText}` : ''}`}
      data-chapter={chapter.id}
      onClick={(e) => onPick(e.currentTarget)}
    >
      <span className="pb-tw">
        <PbTile art={chapter.art} family={family} tone={tone} />
        {label && <span className={`pb-slab pb-l-${label.tone}`} aria-hidden="true">{label.text}</span>}
        <span className="pb-ok" aria-hidden="true"><Check /></span>
      </span>
      <span className="pb-tn" aria-hidden="true">
        {kicker && <small>{kicker}</small>}
        {chapter.name}
      </span>
      <span className="pb-tp" aria-hidden="true">{pressed ? partsText : ''}</span>
    </button>
  )
})
