'use client'

import { useAuth } from '@/components/AuthProvider'
import WeekStrip from '@/components/plan/WeekStrip'
import { Kana } from '@/components/studylab/kana/Kana'
import CreateCard from '@/components/studio/home/CreateCard'
import RecentQuizzes from '@/components/studio/home/RecentQuizzes'
import ResumeCard from '@/components/studio/home/ResumeCard'
import WaitingFor from '@/components/studio/home/WaitingFor'
import { useHome } from '@/components/studio/home/useHome'
import type { LeadItem } from '@/lib/home/next-up'
import '@/components/practice/practice.css'
import '@/components/studio/home/home.css'

/** The quiz page resumes the paused paper when this is set (app/assessment/page.tsx). */
const RESUME_ASSESSMENT_KEY = 'resumeAssessment'

/**
 * The student's Home: what to do next, not a quiz builder. Four blocks:
 * 1. pick up where you left off (a paused quiz, homework due within two days,
 *    Recall cards, or the weakest gap), with the chapter's picture;
 * 2. Create an assessment, which opens Practice, with a few suggestions that
 *    open Practice with their chapter already on the paper;
 * 3. waiting for you: homework, cards and gaps;
 * 4. recent quizzes, each with Retake.
 * The rules live in lib/home/next-up.ts; the data in ./home/useHome.ts.
 */
export default function StudioHome() {
  const h = useHome()
  const { user } = useAuth()

  const onLead = (item: LeadItem) => {
    if (item.kind === 'paused') {
      try {
        sessionStorage.setItem(RESUME_ASSESSMENT_KEY, 'true')
      } catch {
        /* the quiz page falls back to the paused paper anyway */
      }
    }
    if (item.href.startsWith('/practice')) h.toOwnClass()
  }

  return (
    <div className="hm">
      <h1 className="sr-only">Home</h1>
      <div className="hm-head">
        <span className="hm-perch" aria-hidden="true">
          <Kana pose={h.ready ? h.kana.pose : 'happy'} size={52} />
        </span>
        <p className="hm-bub" aria-live="polite" data-on={h.ready ? 'true' : 'false'}>
          {h.ready && h.kana.line.map((part, i) => (typeof part === 'string' ? <span key={i}>{part}</span> : <b key={i}>{part.b}</b>))}
        </p>
        {h.week && user && <WeekStrip userId={user.id} {...h.week} />}
      </div>
      <div className="hm-grid">
        <ResumeCard
          item={h.ready ? h.lead : null}
          loading={!h.ready}
          fan={h.fan}
          gapIds={h.gapIds}
          onGo={onLead}
          onDiscard={h.discardPaused}
        />
        <CreateCard suggestions={h.suggestions} loading={!h.ready} onPick={h.toOwnClass} />
        <WaitingFor cards={h.waiting} loading={!h.waitingReady} />
        <RecentQuizzes quizzes={h.recent} loading={!h.recentReady} failed={h.recentFailed} gapIds={h.gapIds} now={h.now} />
      </div>
    </div>
  )
}
