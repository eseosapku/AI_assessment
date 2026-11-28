'use client'

import { useState } from 'react'
import { splitIntoParagraphs, wordCount, readingMinutes } from '@/lib/passage-paragraphs'
import s from './QuizSit.module.css'

/** Three steps, because a reading text is the one thing on the page that is read. */
const SIZES = ['0.875rem', '0.97rem', '1.09rem'] as const

/**
 * The reading text, inside the question card: beside the question on a wide
 * screen (pinned, scrolling on its own), above it on a phone.
 *
 * Paragraphs are lettered because a Reading paper's exercises depend on it
 * ("match each heading to paragraph C"). The text can be made larger or
 * smaller and folded away; it stays where the learner left it from question
 * to question, because the page keeps this component mounted.
 */
export default function QuizPassage({
  passage,
  source,
  title = 'Reading text',
}: {
  passage: string
  source?: string
  title?: string
}) {
  const [shut, setShut] = useState(false)
  const [size, setSize] = useState(1)
  const paragraphs = splitIntoParagraphs(passage)
  const lettered = paragraphs.length > 1

  return (
    <section className={`${s.ins} ${s.insSticky}`} aria-label={title}>
      <div className={s.insH}>
        <h3>{title}</h3>
        <span className={s.insMeta}>
          {wordCount(passage)} words · {readingMinutes(passage)} min
        </span>
        <span className={s.insTools}>
          {!shut && (
            <>
              <button
                type="button"
                className={s.insSize}
                onClick={() => setSize((n) => Math.max(0, n - 1))}
                disabled={size === 0}
                aria-label="Smaller text"
              >
                A−
              </button>
              <button
                type="button"
                className={s.insSize}
                onClick={() => setSize((n) => Math.min(SIZES.length - 1, n + 1))}
                disabled={size === SIZES.length - 1}
                aria-label="Larger text"
              >
                A+
              </button>
            </>
          )}
          <button type="button" className={s.instog} onClick={() => setShut((v) => !v)} aria-expanded={!shut}>
            {shut ? 'Show the text' : 'Hide the text'}
          </button>
        </span>
      </div>
      {!shut && (
        <div className={s.insBody} tabIndex={0} aria-label={`${title}, scrolls on its own`}>
          {source && <p className={s.insSrc}>{source}</p>}
          {paragraphs.map((p, i) => (
            <p key={i} className={s.insP} style={{ fontSize: SIZES[size] }}>
              {lettered && <em aria-hidden>{p.label}</em>}
              <span>
                {lettered && <span className={s.sr}>{`Paragraph ${p.label}. `}</span>}
                {p.text}
              </span>
            </p>
          ))}
        </div>
      )}
    </section>
  )
}
