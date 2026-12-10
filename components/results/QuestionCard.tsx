'use client'

import { useState, type ReactNode } from 'react'
import ExamFigure from '@/components/ExamFigure'
import QuestionText from '@/components/QuestionText'
import ReportQuestionButton from '@/components/assessment/ReportQuestionButton'
import GapTile from '@/components/tiles/GapTile'
import { LatexText as L } from '@/lib/latex-text'
import { describeSource } from '@/lib/question-source'
import { honestWrittenFeedback } from '@/lib/result-review'
import type { GapTileModel, ResultsModel, ResultsQuestion } from './model'

export const TICK = 'M6 15 L13 22 L28 5'
export const CROSS = 'M7 7 L25 25 M25 7 L7 25'
const RING = 'M10 30 C8 14 24 6 34 7 C50 8 56 22 53 34 C50 48 36 55 24 52 C12 49 7 38 11 27'
const LETTERS = 'ABCDEFGHIJ'

const KIND_LABEL: Record<string, string> = {
  match: 'Matching',
  order: 'Ordering',
  categorize: 'Sorting',
  fill_blank: 'Fill in the gaps',
  true_false: 'True or false',
  multi_select: 'Pick all that apply',
  odd_one_out: 'Odd one out',
}

function sanitizeSvg(svg: string): string {
  return svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/\son\w+="[^"]*"/gi, '')
    .replace(/\son\w+='[^']*'/gi, '')
    .replace(/javascript:/gi, '')
}

/** A hand mark: a green tick or a red cross. */
export function PenMark({ ok, className = 'rs-rm' }: { ok: boolean; className?: string }) {
  return (
    <svg className={`${className} ${ok ? 'rs-ok' : 'rs-no'}`} viewBox="0 0 34 30" aria-hidden="true">
      <path d={ok ? TICK : CROSS} />
    </svg>
  )
}

/** The answer written on dotted lines, with one phrase optionally lit up. */
function Pen({ text, highlight }: { text: string; highlight?: string | null }) {
  if (!text.trim()) return <span className="rs-pen rs-blank">No answer written</span>
  if (highlight) {
    const at = text.toLowerCase().indexOf(highlight.toLowerCase())
    if (at >= 0) {
      return (
        <span className="rs-pen">
          {text.slice(0, at)}
          <mark className="rs-hl rs-on">{text.slice(at, at + highlight.length)}</mark>
          {text.slice(at + highlight.length)}
        </span>
      )
    }
  }
  return <span className="rs-pen">{text}</span>
}

function McqAnswer({ row }: { row: ResultsQuestion }) {
  const q = row.q
  const correct = Number(q.correct_answer)
  return (
    <>
      {!row.answered && <p className="rs-notans">Not answered</p>}
      <div className="rs-opts">
        {(q.options ?? []).map((opt, i) => {
          const mine = row.mcqAnswer === i
          const right = i === correct
          return (
            <div key={i} className={`rs-opt${mine ? ' rs-mine' : ''}`}>
              <span className="rs-loz">
                <b>{LETTERS[i] ?? i + 1}</b>
                {right && (
                  <svg className="rs-rring" viewBox="0 0 60 60" aria-hidden="true">
                    <path d={RING} />
                  </svg>
                )}
              </span>
              <span className="rs-ot">
                <QuestionText>{opt}</QuestionText>
              </span>
              {mine ? (
                <em className={`rs-who ${right ? 'rs-r' : 'rs-w'}`}>{right ? 'Your answer, right' : 'Your answer'}</em>
              ) : right ? (
                <em className="rs-who rs-r">Right answer</em>
              ) : null}
              {mine && <PenMark ok={right} />}
            </div>
          )
        })}
      </div>
    </>
  )
}

function WrittenAnswer({ row }: { row: ResultsQuestion }) {
  const q = row.q
  const grade = row.writtenGrade
  const [active, setActive] = useState<number | null>(null)
  const [showModel, setShowModel] = useState(false)
  const short = Array.isArray(q.short_answer?.accepted) && (q.short_answer?.accepted?.length ?? 0) > 0
  const criteria = grade?.criteria_results ?? []
  const activeCrit = active !== null ? criteria[active] : null
  const highlight = activeCrit?.met ? activeCrit.relevant_quote : null
  const full = row.status === 'right'

  return (
    <>
      <div className="rs-lines">
        <div className="rs-pen-wrap">
          <div className="rs-dots">
            <Pen text={row.writtenAnswer} highlight={highlight} />
          </div>
          {grade && <PenMark ok={full} />}
        </div>
      </div>
      {short && grade && !full && (
        <p className="rs-redline">
          <span>{q.short_answer!.accepted![0]}</span>
          <em className="rs-who rs-r">Right answer</em>
        </p>
      )}

      {row.status === 'pending' && (
        <p className="rs-instr" role="status" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="rs-spin" aria-hidden="true" /> Kana is marking this answer…
        </p>
      )}

      {!short && criteria.length > 0 && (
        <div className="rs-scheme">
          <h3>Mark scheme</h3>
          {criteria.map((cr, i) => {
            const pressed = active === i
            return (
              <div key={i}>
                <button
                  type="button"
                  className="rs-cr"
                  aria-pressed={pressed}
                  onClick={() => setActive(pressed ? null : i)}
                >
                  <PenMark ok={cr.met} />
                  <span>{cr.criterion}</span>
                  <em>{cr.met && cr.relevant_quote ? 'Show where' : 'Why'}</em>
                </button>
                {pressed && cr.note && <p className="rs-crnote">{cr.note}</p>}
              </div>
            )
          })}
        </div>
      )}

      {!short && !grade && row.ungraded && (
        <div className="rs-scheme">
          <h3>Not marked</h3>
          <p className="rs-crnote" style={{ margin: '0 0 6px' }}>
            This answer wasn’t marked, so it scores nothing for now.
          </p>
          {(q.marking_criteria ?? []).map((c, i) => (
            <div key={i} className="rs-cr" style={{ cursor: 'default' }}>
              <span className="rs-crdot" aria-hidden="true">?</span>
              <span>{c}</span>
            </div>
          ))}
        </div>
      )}

      {q.model_answer && !short && (
        <div>
          <button type="button" className="rs-modelbtn" aria-expanded={showModel} onClick={() => setShowModel((v) => !v)}>
            {showModel ? 'Hide the full-marks answer' : 'Show a full-marks answer'}
          </button>
          {showModel && (
            <div className="rs-model">
              <b>Full-marks answer</b>
              <p>
                <L>{q.model_answer}</L>
              </p>
            </div>
          )}
        </div>
      )}
    </>
  )
}

function InteractiveAnswer({ row }: { row: ResultsQuestion }) {
  const items = row.interactiveGrade?.item_results ?? []
  return (
    <div className="rs-items">
      {items.map((it, i) => (
        <div key={i} className="rs-item">
          <span>{it.label}</span>
          <PenMark ok={it.correct} />
        </div>
      ))}
    </div>
  )
}

/** The marks at the top right of a question: [2] and the hand mark. */
function MarkTag({ row }: { row: ResultsQuestion }) {
  if (row.status === 'pending') {
    return (
      <div className="rs-mm" aria-label="Being marked">
        <span>[{row.marks}]</span>
        <b className="rs-wait">
          <span className="rs-spin" aria-hidden="true" />
        </b>
      </div>
    )
  }
  const cls = row.status === 'right' ? 'rs-ok' : row.status === 'part' ? 'rs-part' : 'rs-no'
  return (
    <div className="rs-mm" aria-label={`${row.earned} of ${row.marks} mark${row.marks === 1 ? '' : 's'}`}>
      <span>[{row.marks}]</span>
      <b className={cls}>
        {row.marks === 1 ? (
          <svg viewBox="0 0 34 30" aria-hidden="true" className={cls}>
            <path d={row.earned ? TICK : CROSS} />
          </svg>
        ) : (
          row.earned
        )}
      </b>
    </div>
  )
}

export interface QuestionCardProps {
  row: ResultsQuestion
  model: ResultsModel
  tile: GapTileModel | undefined
  hidden: boolean
  /** Shows "Report a problem" when given. */
  report?: { userId?: string | null } | null
}

export default function QuestionCard({ row, model, tile, hidden, report }: QuestionCardProps) {
  const q = row.q
  const group = q.figureGroup
  const showImage = !!q.image_url && (!group || row.index === group.startIndex)
  const groupLabel =
    showImage && group && group.size > 1
      ? `${model.questions[group.startIndex]?.label ?? group.startIndex + 1}–${model.questions[group.endIndex]?.label ?? group.endIndex + 1}`
      : null
  const source = describeSource(q.source)
  let kana: string | null = null
  if (row.kind === 'written' && row.writtenGrade) {
    const said = honestWrittenFeedback(row.writtenAnswer, row.writtenGrade.general_feedback)
    // A key-marked short answer says "Correct." or names the answer, which the card already shows.
    if (said && !/^correct\.?$/i.test(said) && !/^the expected answer was/i.test(said)) kana = said
  }
  const why = String(q.explanation ?? '').trim()
  let answer: ReactNode
  if (row.kind === 'mcq') answer = <McqAnswer row={row} />
  else if (row.kind === 'written') answer = <WrittenAnswer row={row} />
  else answer = <InteractiveAnswer row={row} />

  return (
    <section
      id={`question-${row.index + 1}`}
      data-qi={row.index}
      className={`rs-rq rs-paper${hidden ? ' rs-hid' : ''}`}
      aria-label={`Question ${row.label}`}
    >
      <div className="rs-qn" aria-hidden="true">
        {row.label}
      </div>
      <div className="rs-rqm">
        <div className="rs-rqt">
          <span className="rs-ttag">
            {tile && <GapTile topic={tile.label} set={tile.set} />}
            <span>{row.topic}</span>
          </span>
          <MarkTag row={row} />
        </div>

        {row.kind === 'interactive' && q.kind && KIND_LABEL[q.kind] && <span className="rs-kindtag">{KIND_LABEL[q.kind]}</span>}

        {groupLabel && <p className="rs-grp">Questions {groupLabel} use this figure.</p>}
        {showImage && (
          <div className="rs-fig">
            <ExamFigure src={q.image_url!} alt={q.image_alt} credit={q.image_credit} lazy />
          </div>
        )}
        {q.diagram_svg && <div className="rs-svgfig" dangerouslySetInnerHTML={{ __html: sanitizeSvg(String(q.diagram_svg)) }} />}
        {q.passage && (
          <details className="rs-insert">
            <summary>Reading extract{q.passage_source ? ` · ${q.passage_source}` : ''}</summary>
            <p>{q.passage}</p>
          </details>
        )}
        {q.scenario && (
          <p className="rs-scen">
            <L>{q.scenario}</L>
          </p>
        )}
        <p className="rs-stem">
          <QuestionText>{q.question}</QuestionText>
        </p>

        {answer}

        {(why || kana) && (
          <div className="rs-why">
            <span className="rs-pin" aria-hidden="true" />
            {why && (
              <>
                <b>{row.status === 'right' ? 'Why it’s right' : 'Why'}</b> <L>{why}</L>
              </>
            )}
            {kana && <span className="rs-kn">{kana}</span>}
          </div>
        )}

        {(source || report) && (
          <div className="rs-rqf">
            {source ? (
              <span className="rs-src">
                <svg className="rs-i" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" />
                  <path d="M8 7h7" />
                </svg>
                <span>
                  <span className="sr-only">Source: </span>From {source}
                </span>
              </span>
            ) : (
              <span />
            )}
            {report && (
              <ReportQuestionButton
                questionIndex={row.index}
                question={q}
                assessmentId={model.assessmentId}
                resultId={model.resultId}
                userId={report.userId ?? null}
              />
            )}
          </div>
        )}
      </div>
    </section>
  )
}
