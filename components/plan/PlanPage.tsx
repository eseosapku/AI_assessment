'use client'

import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import Link from 'next/link'
import { ArrowRight, Check, PencilLine, SlidersHorizontal } from 'lucide-react'
import { useAuth } from '@/components/AuthProvider'
import { PbTile } from '@/components/practice/Tiles'
import { useClassWork } from '@/components/practice/ClassWork'
import { subjectsOf, topSubjects } from '@/components/practice/model'
import { Kana } from '@/components/studylab/kana/Kana'
import { useActiveClass } from '@/lib/hooks/useActiveClass'
import { usePracticeCatalog } from '@/lib/hooks/usePracticeCatalog'
import { usePlanSettings, useStudyPlan } from '@/lib/hooks/useStudyPlan'
import type { HomeWork } from '@/lib/home/next-up'
import { planWork, type PlanWork } from '@/lib/plan-work'
import { fetchRecallSummary } from '@/lib/recall/client'
import { reviewMinutes } from '@/lib/recall/hub-view'
import { planLineParts, type PlanChapter, type PlanSession, type PlanSettings, type StudyPlan } from '@/lib/study-plan'
import { addDays, dayKey, daysBetween, didStudy, longDay, mondayOf, weekdayName, whenWord, type StudyDay } from '@/lib/study-days'
import { familyFor } from '@/lib/studylab/subjectFamily'
import { toneOfSession } from './DayTiles'
import { PlanForm, type PlanDraft } from './PlanForm'
import '@/components/practice/practice.css'
import '@/components/studio/home/home.css'
import './plan.css'
import './plan-page.css'

const UUID_RE = /^[0-9a-f-]{36}$/i
/** Weeks shown before "Show every week". */
const WEEKS = 5

/**
 * The study plan: a calendar with a chapter on each study day until the exams.
 * Days gone by show what was done, and a missed one leaves nothing behind: its
 * chapter has already moved on to the next day (lib/study-plan.ts).
 */
export default function PlanPage() {
  const { user } = useAuth()
  const userId = user?.id && UUID_RE.test(user.id) ? user.id : null
  const cls = useActiveClass()
  const catalog = usePracticeCatalog(cls.saved, userId)
  const { settings, ready, save } = usePlanSettings(userId)
  const subjects = useMemo(() => subjectsOf(catalog.books).filter((s) => s.chapters > 0), [catalog.books])
  const profile = (user?.subjects ?? []).join('|')

  // ── making or changing it: the calendar follows the form as it is filled in ──
  const [draft, setDraft] = useState<PlanDraft | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const loading = catalog.loading || catalog.statesLoading || (!!userId && !ready)
  useEffect(() => {
    if (loading || settings || draft || !subjects.length) return
    setDraft({ examDate: null, days: [1, 2, 3, 4, 5], subjects: topSubjects(subjects, profile ? profile.split('|') : [], 3) })
  }, [loading, settings, draft, subjects, profile])

  const [startedOn] = useState(() => dayKey())
  const shown = useMemo<PlanSettings | null>(
    () => (draft ? (draft.days.length && draft.subjects.length ? { v: 1, ...draft, startedOn: settings?.startedOn ?? startedOn } : null) : settings),
    [draft, settings, startedOn],
  )
  const { today, plan, chapters, activity, streak } = useStudyPlan(userId, catalog, shown)

  // What has its own date: work a teacher has set, and today's Recall cards.
  const classes = useClassWork(user ? { id: user.id, email: user.email, studentId: user.studentId ?? null } : null, false)
  const work = useMemo(
    () => planWork(classes.work.filter((w) => w.canStart).map((w): HomeWork => ({ id: w.id, title: w.title, dueAt: w.deadline, subject: w.subject, classroom: w.classroom, count: w.count, started: w.status === 'started', topics: w.topics })), shown, today),
    [classes.work, shown, today],
  )
  const [cards, setCards] = useState(0)
  useEffect(() => {
    if (!userId) return
    let live = true
    // A count that didn't load is left off; Recall itself says when it can't be reached.
    fetchRecallSummary(userId).then((r) => live && setCards(Math.max(0, Number(r.due_today) || 0))).catch(() => {})
    return () => { live = false }
  }, [userId, today])

  const [picked, setPicked] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  const day = picked ?? (plan?.doneToday || work.some((w) => w.day === today) ? today : plan?.next?.day ?? today)
  const panelRef = useRef<HTMLHeadingElement>(null)

  const onSave = async () => {
    if (!shown || saving) return
    setSaving(true)
    setError(null)
    try {
      await save(shown)
    } catch {
      // It is in this browser either way (useStudyPlan), so the plan is usable; say what is missing.
      setError('Your plan is saved on this device only. We’ll try again next time you open it.')
    }
    setSaving(false)
    setDraft(null)
    setPicked(null)
    requestAnimationFrame(() => panelRef.current?.focus())
  }

  const unit = cls.saved.curriculum === 0 ? 'unit' : 'chapter'
  const line = loading ? ['Let me look at your books.'] : !subjects.length ? ['I don’t have books for your class yet. Choose another class in Settings.'] : !plan ? ['Pick at least one day and one subject.'] : planLineParts(plan, { chapterWord: unit })

  return (
    <div className="pl sp hm">
      <div className="sp-head">
        <span className="hm-perch" aria-hidden="true"><Kana pose={loading ? 'think' : plan?.leftOver ? 'concerned' : 'happy'} size={52} /></span>
        <div className="sp-say">
          <h1>{settings && !draft ? 'Your study plan' : settings ? 'Change your plan' : 'Make your study plan'}</h1>
          <p aria-live="polite">{line.map((p, i) => (typeof p === 'string' ? <span key={i}>{p}</span> : <b key={i}>{p.b}</b>))}</p>
        </div>
        {settings && !draft && (
          <button type="button" className="sp-change" onClick={() => setDraft({ examDate: settings.examDate, days: settings.days, subjects: settings.subjects })}>
            <SlidersHorizontal aria-hidden="true" />
            <span>
              <b>Change plan</b>
              <small>{settings.examDate ? `Exams from ${longDay(settings.examDate, today)}` : 'No exam date yet'}</small>
            </span>
          </button>
        )}
      </div>
      {error && <p className="pl-err sp-err" role="alert">{error}</p>}

      <div className="sp-grid">
        <section className="sp-cal" aria-label="Calendar">
          <Calendar
            today={today}
            settings={shown}
            plan={plan}
            chapters={chapters}
            days={activity.days}
            work={work}
            picked={draft ? null : day}
            all={all}
            onAll={() => setAll(true)}
            onPick={(d) => setPicked(d)}
            waiting={loading}
          />
        </section>

        <section className="sp-side" aria-labelledby="sp-side-h">
          {draft ? (
            <PlanForm
              draft={draft}
              subjects={subjects}
              today={today}
              unit={unit}
              saving={saving}
              onChange={setDraft}
              onSave={() => void onSave()}
              onCancel={settings ? () => setDraft(null) : undefined}
            />
          ) : loading ? (
            <div className="sp-sk" aria-hidden="true" />
          ) : plan && shown ? (
            <DayPanel day={day} today={today} work={work.filter((w) => w.day === day)} cards={day === today ? cards : 0} plan={plan} settings={shown} done={activity.days.find((d) => d.day === day)} chapters={chapters} streak={streak.days} headRef={panelRef} />
          ) : (
            <h2 id="sp-side-h" className="sr-only">Day</h2>
          )}
        </section>
      </div>
    </div>
  )
}

function Calendar({ today, settings, plan, chapters, days, work, picked, all, onAll, onPick, waiting }: {
  today: string
  settings: PlanSettings | null
  plan: StudyPlan | null
  chapters: PlanChapter[]
  days: StudyDay[]
  work: PlanWork[]
  picked: string | null
  all: boolean
  onAll: () => void
  onPick: (day: string) => void
  waiting: boolean
}) {
  const exam = settings?.examDate && settings.examDate >= today ? settings.examDate : null
  const byDay = useMemo(() => {
    const m = new Map<string, PlanSession[]>()
    for (const s of plan?.sessions ?? []) m.set(s.day, [...(m.get(s.day) ?? []), s])
    return m
  }, [plan])
  const did = useMemo(() => new Map(days.filter(didStudy).map((d) => [d.day, d])), [days])
  const art = useMemo(() => new Map(chapters.map((c) => [c.topicId, c])), [chapters])

  // From last week if something was done in it, so the page never opens on empty days.
  const lastWeek = addDays(mondayOf(today), -7)
  const from = [...did.keys()].some((d) => d >= lastWeek && d < mondayOf(today)) ? lastWeek : mondayOf(today)
  const lastPlanned = exam ?? plan?.sessions[plan.sessions.length - 1]?.day ?? addDays(today, 28)
  const total = Math.floor(daysBetween(from, lastPlanned) / 7) + 1
  const weeks = all || total <= WEEKS + 1 ? total : WEEKS

  return (
    <>
      <div className="sp-dow" aria-hidden="true">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <span key={d}>{d}</span>)}
      </div>
      <ol className="sp-days" data-wait={waiting || undefined}>
        {Array.from({ length: weeks * 7 }, (_, i) => {
          const d = addDays(from, i)
          const n = Number(d.slice(8))
          const mine = byDay.get(d) ?? []
          const past = did.get(d)
          const q = past?.quizzes[past.quizzes.length - 1]
          const c = q?.topicId ? art.get(q.topicId) : undefined
          const isExam = d === exam
          const set = work.filter((w) => w.day === d)
          const what = [
            isExam ? 'exams start' : past ? 'done' : mine.length ? mine.map((s) => s.title).join(', ') : d < today ? 'nothing done' : set.length ? '' : 'free',
            ...set.map((w) => `homework, ${w.title}`),
          ].filter(Boolean).join(', ')
          const open = isExam || !!past || mine.length > 0 || set.length > 0 || d === today
          return (
            <li key={d}>
              <button
                type="button"
                className={`sp-c${d === today ? ' sp-now' : ''}${d < today ? ' sp-past' : ''}${isExam ? ' sp-exam' : ''}${past ? ' sp-did' : ''}`}
                aria-pressed={picked === d}
                aria-label={`${weekdayName(d)} ${longDay(d)}: ${what}`}
                disabled={!open || picked === null}
                onClick={() => onPick(d)}
              >
                <span className="sp-n">{n === 1 || i === 0 ? `${n} ${longDay(d).split(' ')[1].slice(0, 3)}` : n}</span>
                {set.length > 0 && <span className="sp-hw" data-urgent={set.some((w) => w.urgent) || undefined}><PencilLine aria-hidden="true" />{set.length > 1 && set.length}</span>}
                {isExam ? (
                  <b className="sp-ex">Exams</b>
                ) : past ? (
                  <span className="sp-done">
                    {q && <PbTile art={c?.art ?? null} family={familyFor(q.subject).name} tone="solid" />}
                    <span className="sp-tick"><Check strokeWidth={3.4} /></span>
                  </span>
                ) : mine[0] ? (
                  <span className="sp-to" data-n={mine.length}>
                    {mine.slice(0, 3).map((s) => <PbTile key={s.key} art={s.art} family={familyFor(s.subject).name} tone={toneOfSession(s)} />)}
                  </span>
                ) : null}
                {!mine[0] && !past && !isExam && set[0] && <span className="sp-nm sp-nm-hw">{set.length > 1 ? `${set.length} homeworks` : set[0].title}</span>}
                {mine[0] && !past && !isExam && <span className="sp-nm">{mine.length > 1 ? `${mine.length} ${mine.every((s) => s.kind === 'mix') ? 'quizzes' : 'to do'}` : mine[0].kind === 'check' ? `${mine[0].subject} check` : mine[0].title}</span>}
              </button>
            </li>
          )
        })}
      </ol>
      {weeks < total && (
        <button type="button" className="sp-more" onClick={onAll}>
          {exam ? `Show every week to ${longDay(exam, today)}` : `Show all ${total} weeks`}
        </button>
      )}
    </>
  )
}

function DayPanel({ day, today, work, cards, plan, settings, done, chapters, streak, headRef }: {
  day: string
  today: string
  /** Homework laid on this day. */
  work: PlanWork[]
  /** Recall cards due, on today only. */
  cards: number
  plan: StudyPlan
  settings: PlanSettings
  done?: StudyDay
  chapters: PlanChapter[]
  streak: number
  headRef: RefObject<HTMLHeadingElement>
}) {
  const when = whenWord(day, today)
  const near = when === 'today' || when === 'tomorrow' || when === 'yesterday'
  const sessions = plan.sessions.filter((s) => s.day === day)
  const studied = didStudy(done)
  const name = new Map(chapters.map((c) => [c.topicId, c]))
  const isExam = day === settings.examDate

  return (
    <>
      <div className="sp-dh">
        <h2 id="sp-side-h" ref={headRef} tabIndex={-1}>{near ? when.charAt(0).toUpperCase() + when.slice(1) : weekdayName(day)}</h2>
        <span>{near ? `${weekdayName(day)} ${longDay(day)}` : longDay(day)}</span>
      </div>
      {isExam && <p className="sp-p">Your exams start. Good luck.</p>}
      {studied && done && (
        <ul className="sp-list">
          {done.quizzes.map((q, i) => {
            const c = q.topicId ? name.get(q.topicId) : undefined
            return (
              <li key={i} className="sp-row">
                <PbTile art={c?.art ?? null} family={familyFor(q.subject).name} tone="solid" size={54} />
                <span><b>{c?.name ?? `${q.subject} quiz`}</b><small>Quiz</small></span>
                <strong>{q.pct}%</strong>
              </li>
            )
          })}
          {done.lessons > 0 && <li className="sp-line"><Check aria-hidden="true" />{done.lessons === 1 ? 'A lesson with Kana' : `${done.lessons} lessons with Kana`}</li>}
          {done.cards > 0 && <li className="sp-line"><Check aria-hidden="true" />{done.cards === 1 ? 'Recall cards' : `${done.cards} Recall cards`}</li>}
        </ul>
      )}
      {day === today && studied && (
        <p className="sp-p">{streak >= 2 ? <b>{streak}-day streak. </b> : null}That’s today done.{plan.next ? ` Next is ${plan.next.title}, ${whenWord(plan.next.day, today)}.` : ''}</p>
      )}
      {work.map((w, i) => (
        <article key={w.id} className="sp-s sp-s-hw">
          <span className="sp-hwt" aria-hidden="true"><PencilLine /></span>
          <div>
            <h3>{w.title}</h3>
            <p>{['Homework', w.classroom || w.subject, w.count ? `${w.count} question${w.count === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ')}</p>
            <p className={w.urgent ? 'sp-gap' : undefined}>{w.due}</p>
          </div>
          <Link href={w.href} className={day === today && i === 0 ? 'pl-go' : 'pl-b2'}>
            {w.started ? 'Carry on' : day === today ? 'Start' : 'Do it now'}
            {day === today && i === 0 && <ArrowRight aria-hidden="true" />}
          </Link>
        </article>
      ))}
      {sessions.map((s, i) => (
        <article key={s.key} className="sp-s">
          <PbTile art={s.art} family={familyFor(s.subject).name} tone={toneOfSession(s)} size={92} />
          <div>
            <h3>{s.title}</h3>
            <p>{s.kind === 'check' || s.kind === 'mix' ? s.what : `${s.subject}. ${s.what}`}</p>
            <p className={s.kind === 'fix' ? 'sp-gap' : undefined}>{s.why}</p>
          </div>
          <Link href={s.href} className={day === today && i === 0 && !work.length ? 'pl-go' : 'pl-b2'}>
            {day === today ? 'Start' : 'Do it now'}
            {day === today && i === 0 && !work.length && <ArrowRight aria-hidden="true" />}
          </Link>
        </article>
      ))}
      {cards > 0 && (
        <Link href="/recall/review" className="sp-rc">
          <span><b>{cards} Recall card{cards === 1 ? '' : 's'} due</b><small>About {reviewMinutes(cards)} minute{reviewMinutes(cards) === 1 ? '' : 's'}</small></span>
          <em>Review</em>
        </Link>
      )}
      {!studied && !sessions.length && !work.length && !isExam && (
        <p className="sp-p">{day < today ? 'Nothing that day. Its work moved on to the next one.' : `A free day.${plan.next ? ` Next is ${plan.next.title}, ${whenWord(plan.next.day, today)}.` : ''}`}</p>
      )}
      {day === today && !studied && !work.length && plan.next && plan.next.day !== today && (
        <Link href={plan.next.href} className="pl-b2">Do it now</Link>
      )}
    </>
  )
}
