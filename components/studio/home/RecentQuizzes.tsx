'use client'

import Link from 'next/link'
import { FileText, RotateCcw } from 'lucide-react'
import { PbTile } from '@/components/practice/Tiles'
import { familyFor } from '@/lib/studylab/subjectFamily'
import { rememberRetakeOrigin } from '@/lib/assessment-retake'
import { agoLabel, type RecentQuiz } from '@/lib/home/next-up'

/**
 * 4. Recent quizzes: what each was on, the score, and Retake. Retake sits the
 * same paper again with a clean slate (/assessment?retake=, the path the old
 * quiz cards used); the score to beat travels with it, as from Results.
 */
export default function RecentQuizzes({
  quizzes,
  loading,
  failed,
  gapIds,
  now,
}: {
  quizzes: RecentQuiz[]
  loading: boolean
  failed: boolean
  gapIds: ReadonlySet<number>
  now: Date
}) {
  return (
    <section className="hm-recent" aria-labelledby="hm-qh">
      <h2 id="hm-qh" className="hm-lh">Recent quizzes</h2>
      {loading ? (
        <div className="hm-rl">
          <p className="sr-only" role="status">Loading recent quizzes</p>
          {[0, 1, 2].map((i) => (
            <div key={i} className="hm-rrow" aria-hidden="true">
              <span className="hm-sk" style={{ width: 40, height: 40 }} />
              <span className="hm-sk" style={{ width: '70%', height: 14 }} />
              <span />
              <span className="hm-sk" style={{ width: 88, height: 36, borderRadius: 999 }} />
            </div>
          ))}
        </div>
      ) : quizzes.length === 0 ? (
        <div className="hm-rempty">
          <FileText aria-hidden="true" />
          <span>
            <b>{failed ? 'Your quizzes didn’t load' : 'Your quizzes show here'}</b>
            {failed ? 'Check your connection, then open Home again.' : 'with their scores, ready to retake.'}
          </span>
        </div>
      ) : (
        <ul className="hm-rl">
          {quizzes.slice(0, 4).map((q) => {
            const pct = Math.round(q.pct)
            return (
              <li key={q.id} className="hm-rrow">
                <PbTile art={q.art} family={familyFor(q.subject).name} tone={q.topicId !== null && gapIds.has(q.topicId) ? 'gap' : 'solid'} size={40} />
                <span className="hm-tt">
                  {/* The title opens the results; on an Open row the button already does, so it isn't linked twice. */}
                  {q.canRetake ? (
                    <Link href={`/results/${encodeURIComponent(q.id)}`}>
                      <b>{q.title}</b>
                    </Link>
                  ) : (
                    <b>{q.title}</b>
                  )}
                  <span>{q.subject} {'·'} {agoLabel(q.at, now)}</span>
                </span>
                <span className={`hm-scr${pct < 50 ? ' hm-lo' : ''}`}>{pct}%</span>
                {q.canRetake ? (
                  <Link
                    className="hm-rtk"
                    href={`/assessment?retake=${encodeURIComponent(q.id)}`}
                    onClick={() => rememberRetakeOrigin({ subject: q.subject, score: q.pct })}
                    aria-label={`Retake ${q.title}`}
                  >
                    <RotateCcw aria-hidden="true" />
                    Retake
                  </Link>
                ) : (
                  <Link className="hm-rtk" href={`/results/${encodeURIComponent(q.id)}`} aria-label={`Open ${q.title}`}>
                    Open
                  </Link>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
