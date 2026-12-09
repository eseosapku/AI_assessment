'use client'

import { useLayoutEffect, useRef, useState, type CSSProperties, type Ref } from 'react'
import ExamFigure from '@/components/ExamFigure'
import { PbTile } from '@/components/practice/Tiles'
import { LatexText } from '@/lib/latex-text'
import { daysUntil, subjectOf } from '@/lib/recall/hub-view'
import { stripQuiz } from '@/lib/recall/kana-line'
import type { RecallCardView } from '@/lib/recall/types'
import { familyFor } from '@/lib/studylab/subjectFamily'

/** Strips scripts and handlers from a stored diagram before it is drawn. */
function sanitizeSvg(svg: string): string {
  return svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/\son\w+="[^"]*"/gi, '')
    .replace(/\son\w+='[^']*'/gi, '')
    .replace(/javascript:/gi, '')
}

/** A card's question, and the credit a real image carries ("Image: ...", added when the card was made). */
export function splitFront(front: string): { text: string; credit: string } {
  const m = /\n\s*\nImage: ([\s\S]*)$/.exec(front)
  return m ? { text: front.slice(0, m.index).trim(), credit: `Image: ${m[1].trim()}` } : { text: front.trim(), credit: '' }
}

/** A card's answer: the right option first (set in bold), then the explanation. */
export function splitBack(back: string): { answer: string; why: string } {
  const i = back.indexOf('\n\n')
  return i < 0 ? { answer: back.trim(), why: '' } : { answer: back.slice(0, i).trim(), why: back.slice(i + 2).trim() }
}

/** The question's size by its length: a short one is the hero, a long one reads as a sentence. */
const frontSize = (text: string) => (text.length <= 70 ? 'rv-l' : text.length <= 150 ? 'rv-m' : 'rv-s')

/** The card's name: its chapter; else its quiz; else its subject. */
export function cardTitle(card: Pick<RecallCardView, 'chapter' | 'sourceQuiz' | 'subject'>): string {
  if (card.chapter) return card.chapter
  if (card.sourceQuiz) return stripQuiz(card.sourceQuiz)
  return subjectOf(card.subject) || 'Recall card'
}

/** The little label in the corner: Again (forgotten this session), New card, or when it was last seen. */
export function seenLabel(card: Pick<RecallCardView, 'timesSeen' | 'last_reviewed_at'>, again: boolean, now: Date): { text: string; isNew: boolean } | null {
  if (again) return { text: 'Again', isNew: false }
  if (!card.timesSeen) return { text: 'New card', isNew: true }
  const at = card.last_reviewed_at ? new Date(card.last_reviewed_at) : null
  if (!at || Number.isNaN(at.getTime())) return null
  const d = -daysUntil(at, now)
  return { text: d <= 0 ? 'Seen today' : d === 1 ? 'Last seen yesterday' : `Last seen ${d} days ago`, isNew: false }
}

/**
 * Whether the element's content is taller than its box (it scrolls, so it takes keyboard focus), and whether there
 * is more below what shows (the answer fades out at the card's edge until you reach the end).
 */
function useOverflows(ref: { current: HTMLElement | null }, key: unknown): { over: boolean; more: boolean } {
  const [state, setState] = useState({ over: false, more: false })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const check = () => {
      const over = el.scrollHeight > el.clientHeight + 1
      const more = over && el.scrollTop + el.clientHeight < el.scrollHeight - 2
      setState((s) => (s.over === over && s.more === more ? s : { over, more }))
    }
    check()
    const ro = new ResizeObserver(check)
    ro.observe(el)
    for (const kid of el.children) ro.observe(kid)
    el.addEventListener('scroll', check, { passive: true })
    return () => {
      ro.disconnect()
      el.removeEventListener('scroll', check)
    }
  }, [ref, key])
  return state
}

export type ReviewCardProps = {
  card: RecallCardView
  /** "Card 3 of 7", for screen readers. */
  label: string
  revealed: boolean
  /** Forgotten earlier in this session. */
  again: boolean
  now: Date
  /** Comes in after the card before it has hopped away (ms); null: no entrance. */
  enterDelay: number | null
  cardRef?: Ref<HTMLElement>
  answerRef?: Ref<HTMLDivElement>
  /** The question text's id: Show answer is described by it, so a screen reader reads each new question. */
  frontId?: string
}

/**
 * One Recall card, the hero of the review: the chapter's picture and name, the quiz it came from, the question
 * (with its diagram or image), and under a dashed rule the answer once it is shown. Long questions and answers
 * scroll inside the card, so the buttons under it never move. Ported from the approved mockup (rcCard).
 */
export default function ReviewCard({ card, label, revealed, again, now, enterDelay, cardRef, answerRef, frontId }: ReviewCardProps) {
  const family = familyFor(card.subject).name
  const subject = subjectOf(card.subject)
  const quiz = card.sourceQuiz ? `from your ${stripQuiz(card.sourceQuiz)} quiz` : ''
  const seen = seenLabel(card, again, now)
  const { text, credit } = splitFront(card.front)
  const { answer, why } = splitBack(card.back)
  const svg = !card.front_image_url && card.front_diagram_svg ? sanitizeSvg(card.front_diagram_svg) : ''
  const hasFigure = Boolean(card.front_image_url || svg)

  const qRef = useRef<HTMLDivElement | null>(null)
  const aRef = useRef<HTMLDivElement | null>(null)
  const { over: qOver, more: qMore } = useOverflows(qRef, card.front)
  const { over: aOver, more } = useOverflows(aRef, revealed)
  const setA = (el: HTMLDivElement | null) => {
    aRef.current = el
    if (typeof answerRef === 'function') answerRef(el)
    else if (answerRef) (answerRef as { current: HTMLDivElement | null }).current = el
  }

  return (
    <article
      ref={cardRef}
      className={`rv-card pb-f-${family}${enterDelay !== null ? ' rv-enter' : ''}`}
      style={enterDelay ? ({ '--rv-delay': `${enterDelay}ms` } as CSSProperties) : undefined}
      aria-label={label}
    >
      <header className="rv-h">
        <PbTile art={card.art} family={family} tone="solid" />
        <span className="rv-src">
          <b>{cardTitle(card)}</b>
          {(subject || quiz) && (
            <small>
              {subject}
              {quiz && <span className="rv-fq">{subject ? ' \u00b7 ' : ''}{quiz}</span>}
            </small>
          )}
        </span>
        {seen && <span className={`rv-seen${seen.isNew ? ' rv-new' : ''}`}>{seen.text}</span>}
      </header>

      {/* The question and its figure scroll together when they don't fit (a phone, a long question). */}
      <div
        ref={qRef}
        className={`rv-q${hasFigure ? ' rv-q-fig' : ''}`}
        data-rv-scroll=""
        tabIndex={qOver ? 0 : undefined}
        aria-label={qOver ? 'Question' : undefined}
        role={qOver ? 'region' : undefined}
      >
        <div className="rv-qt">
          <p id={frontId} className={`rv-front ${frontSize(text)}`}><LatexText>{text}</LatexText></p>
          {credit && <p className="rv-credit">{credit}</p>}
        </div>
        {card.front_image_url ? (
          <figure className="rv-fig"><ExamFigure src={card.front_image_url} alt="The question's figure" /></figure>
        ) : svg ? (
          <figure className="rv-fig"><div className="rv-svg" dangerouslySetInnerHTML={{ __html: svg }} /></figure>
        ) : null}
      </div>
      {qMore && <span className="rv-qmore" aria-hidden="true" />}

      <div
        ref={setA}
        className={`rv-a${revealed ? ' rv-on' : ''}`}
        data-rv-scroll=""
        role="region"
        aria-label="Answer"
        tabIndex={revealed ? (aOver ? 0 : -1) : undefined}
      >
        {revealed ? (
          <>
            <p className="rv-ak">Answer</p>
            <p className="rv-back"><LatexText>{answer}</LatexText></p>
            {why && <p className="rv-why"><LatexText>{why}</LatexText></p>}
          </>
        ) : (
          <p className="rv-wait">Say the answer in your head first</p>
        )}
      </div>
      {revealed && more && <span className="rv-more" aria-hidden="true" />}
    </article>
  )
}
