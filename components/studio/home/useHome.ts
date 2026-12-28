'use client'

import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/components/AuthProvider'
import { useClassWork } from '@/components/practice/ClassWork'
import { subjectsOf, topSubjects } from '@/components/practice/model'
import { toPaper, type PaperRow } from '@/components/progress/model'
import { useActiveClass } from '@/lib/hooks/useActiveClass'
import { usePracticeCatalog } from '@/lib/hooks/usePracticeCatalog'
import { usePlanSettings, useStudyPlan } from '@/lib/hooks/useStudyPlan'
import { usePausedAssessment } from '@/lib/hooks/useStudentDashboard'
import { planWork } from '@/lib/plan-work'
import { cleanChapterName, lowestGap } from '@/lib/studylab/rack'
import {
  kanaHomeLine,
  planItem,
  openPracticeItem,
  pickResume,
  pickStarters,
  pickSuggestions,
  startItem,
  waitingFor,
  dueSoon,
  type HomeChapter,
  type HomeGap,
  type HomeWork,
  type LeadItem,
  type RecentQuiz,
} from '@/lib/home/next-up'
import { firstQuizHref, readyQuizFor } from '@/lib/ready'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

type Load<T> = { data: T; done: boolean; failed: boolean }

/** One GET, read once per user. A failure leaves `fallback` and says so. */
function useGet<T>(url: string | null, read: (json: any) => T, fallback: T): Load<T> {
  const [state, setState] = useState<Load<T>>({ data: fallback, done: false, failed: false })
  useEffect(() => {
    if (!url) {
      setState({ data: fallback, done: true, failed: false })
      return
    }
    const ctrl = new AbortController()
    setState((s) => ({ ...s, done: false }))
    fetch(url, { signal: ctrl.signal })
      .then(async (res) => {
        const json = await res.json().catch(() => null)
        setState(res.ok ? { data: read(json), done: true, failed: false } : { data: fallback, done: true, failed: true })
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setState({ data: fallback, done: true, failed: true })
      })
    return () => ctrl.abort()
  }, [url]) // eslint-disable-line react-hooks/exhaustive-deps
  return state
}

const NO_ROWS: PaperRow[] = []
const NO_BOOKS: typeof usePracticeCatalog extends (...a: any) => infer R ? R extends { books: infer B } ? B : never : never = []
const NO_TRAYS: typeof usePracticeCatalog extends (...a: any) => infer R ? R extends { trays: infer T } ? T : never : never = []

/**
 * Everything Home shows, from:
 * - the saved class's books and the Gap Map's chapters (usePracticeCatalog, the
 *   same states Practice and Gap Maps draw): gaps, pictures, chapters to start;
 * - /api/progress: recent quizzes, with the chapters they were on;
 * - /api/recall/summary: `due_today` only;
 * - class work (useClassWork, Practice's): homework that can be started;
 * - the paused quiz on this device.
 * Gaps are limited to the class's books, so every suggestion opens in Practice
 * with its chapter on the paper.
 */
export function useHome() {
  const { user } = useAuth()
  const cls = useActiveClass()
  const id = user?.id && UUID_RE.test(user.id) ? user.id : null
  const isUniversity = user?.educationLevel === 'university'
  const catalog = usePracticeCatalog(cls.saved, id)
  const work = useClassWork(user ? { id: user.id, email: user.email, studentId: user.studentId ?? null } : null, false)
  const { pausedAssessment, discardPaused } = usePausedAssessment()
  const papers = useGet<PaperRow[]>(id ? `/api/progress?user_id=${encodeURIComponent(id)}` : null, (j) => (Array.isArray(j?.data?.papers) ? j.data.papers : NO_ROWS), NO_ROWS)
  const recall = useGet<number>(id ? `/api/recall/summary?user_id=${encodeURIComponent(id)}` : null, (j) => Math.max(0, Number(j?.due_today) || 0), 0)
  const [now] = useState(() => new Date())

  // University students have no school chapters: no starters, gaps or suggestions, so the lead card is the plain Practice item.
  const books = isUniversity ? NO_BOOKS : catalog.books
  const trays = isUniversity ? NO_TRAYS : catalog.trays
  const chapters = useMemo<HomeChapter[]>(
    () => books.flatMap((b) => b.chapters.map((c) => ({ topicId: c.id, textbookId: b.id, name: c.name, subject: b.subject, art: c.art }))),
    [books],
  )

  // The Gap Map's gap chapters that are in the class's books. A chapter name in two of the subject's books
  // (a coursebook and its workbook) is listed once, at its lowest score, with both books' gaps counted,
  // so the total matches what Gap Maps shows for the class.
  const gaps = useMemo<HomeGap[]>(() => {
    const byId = new Map(chapters.map((c) => [c.topicId, c]))
    const kept = new Map<string, HomeGap>()
    for (const t of trays) {
      for (const c of t.chapters) {
        if (c.state !== 'gap' || c.ownTopic) continue
        const ch = byId.get(c.topicId)
        if (!ch) continue
        const g: HomeGap = { topicId: ch.topicId, textbookId: ch.textbookId, name: ch.name, subject: ch.subject, art: ch.art ?? c.art, score: lowestGap(c) ?? 0, gapCount: Math.max(1, c.gapCount) }
        const key = `${ch.subject}|${ch.name.toLowerCase()}`
        const was = kept.get(key)
        if (!was) kept.set(key, g)
        else kept.set(key, g.score < was.score ? { ...g, gapCount: g.gapCount + was.gapCount } : { ...was, gapCount: was.gapCount + g.gapCount })
      }
    }
    return [...kept.values()]
  }, [trays, chapters])
  const gapIds = useMemo(() => new Set(gaps.map((g) => g.topicId)), [gaps])

  // Pictures by chapter id: the class's books first, then any Gap Map chapter (another class's book).
  const artById = useMemo(() => {
    const m = new Map<number, string | null>()
    for (const t of trays) for (const c of t.chapters) if (c.art) m.set(c.topicId, c.art)
    for (const c of chapters) if (c.art) m.set(c.topicId, c.art)
    return m
  }, [trays, chapters])

  const recent = useMemo<RecentQuiz[]>(() => {
    const out: RecentQuiz[] = []
    for (const row of papers.data) {
      const p = toPaper(row)
      if (!p) continue
      const topicId = p.topicIds[0] ?? null
      const named = chapters.find((c) => c.topicId === topicId)
      out.push({
        id: p.id,
        title: p.title,
        subject: p.subject,
        pct: p.exact,
        at: p.at,
        topicId,
        // Only a chapter of the class's books can be put on Practice's paper, so only those carry a book.
        textbookId: named?.textbookId ?? null,
        chapter: named?.name ?? (row.topics?.[0] ? cleanChapterName(row.topics[0]) : null),
        art: topicId !== null ? artById.get(topicId) ?? null : null,
        canRetake: !!row.assessmentId && !row.fromAssignment,
        isClass: p.isClass,
      })
    }
    return out.sort((a, b) => b.at - a.at)
  }, [papers.data, chapters, artById])

  const homework = useMemo<HomeWork[]>(
    () => work.work.filter((w) => w.canStart).map((w) => ({ id: w.id, title: w.title, dueAt: w.deadline, subject: w.subject, classroom: w.classroom, count: w.count, started: w.status === 'started', topics: w.topics })),
    [work.work],
  )
  const anyWork = work.work.some((w) => w.bucket !== 'finished')

  // The study plan: the week beside Kana, and the lead card once there is a plan.
  const planner = usePlanSettings(isUniversity ? null : id)
  const source = useMemo(() => ({ books, trays }), [books, trays])
  const study = useStudyPlan(id, source, planner.settings)

  const onPlan = useMemo(() => planWork(homework, planner.settings, study.today), [homework, planner.settings, study.today])

  const statesReady = !catalog.loading && (!id || !catalog.statesLoading)
  const planReady = !id || isUniversity || (planner.ready && study.activity.ready)
  const ready = papers.done && recall.done && !work.loading && statesReady && planReady
  const first = papers.done && !papers.failed && papers.data.length === 0

  const tried = useMemo(() => {
    const s = new Set<number>()
    for (const t of trays) for (const c of t.chapters) if (c.triedCount > 0) s.add(c.topicId)
    for (const q of recent) if (q.topicId !== null) s.add(q.topicId)
    return s
  }, [trays, recent])
  const profileSubjects = Array.isArray(user?.subjects) ? (user.subjects as string[]) : []
  const starters = useMemo(() => {
    const order = topSubjects(subjectsOf(books), profileSubjects, 99)
    return pickStarters(books, { order, tried, max: 4 })
  }, [books, tried, profileSubjects.join('|')]) // eslint-disable-line react-hooks/exhaustive-deps

  const resume = useMemo(
    () => pickResume({ paused: pausedAssessment, homework, onToday: planner.settings ? onPlan.filter((w) => w.day === study.today).map((w) => w.id) : [], recallDue: recall.data, gaps, now, chapters }),
    [pausedAssessment, homework, planner.settings, onPlan, study.today, recall.data, gaps, now, chapters],
  )
  // A first quiz that is written already opens at once, so it goes before the plan's own first check.
  const readyFirst = useMemo<LeadItem | null>(() => {
    if (!first) return null
    const order = topSubjects(subjectsOf(books), profileSubjects, 99)
    const all = books.flatMap((b) => b.chapters.filter((c) => readyQuizFor(c.id) && !tried.has(c.id)).map((c) => ({ topicId: c.id, textbookId: b.id, name: c.name, subject: b.subject, art: c.art })))
    const at = (s: string) => order.indexOf(s.trim().toLowerCase())
    const pick = all.sort((a, b) => at(a.subject) - at(b.subject))[0]
    return pick ? { ...startItem(pick, true), href: firstQuizHref(pick.topicId) } : null
  }, [first, books, tried, profileSubjects.join('|')]) // eslint-disable-line react-hooks/exhaustive-deps
  const next = study.plan?.next ?? null
  const lead = useMemo<LeadItem>(() => (!resume ? readyFirst : null) ?? (next && (!resume || resume.kind === 'gap') ? planItem(next, study.today) : null) ?? resume ?? (starters[0] ? startItem(starters[0], first) : openPracticeItem(first)), [resume, readyFirst, starters, first, next, study.today])
  // A first quiz's chapter is offered again as "Start with …", as the approved mockup does; otherwise never twice.
  const suggestions = useMemo(
    () => pickSuggestions(recent, gaps, { skip: lead.kind !== 'first' ? [lead.topicId] : [], starters, first }),
    [recent, gaps, lead, starters, first],
  )
  // Cards name the latest quizzes, the same basis as the Recall card's fan.
  const cardSources = useMemo(() => recent.map((q) => q.title), [recent])
  const waiting = useMemo(
    () => waitingFor({ homework, recallDue: recall.data, gaps, now, anyWork, cardSources }),
    [homework, recall.data, gaps, now, anyWork, cardSources],
  )
  const firstName = user?.name?.split(' ')[0] || 'there'
  const kana = kanaHomeLine(lead, { firstName, first, soonCount: homework.filter((w) => dueSoon(w, now)).length, cards: recall.data, doneToday: study.plan?.doneToday, daysToExam: study.plan?.daysToExam })

  // Recall's fan: the chapters of the latest quizzes, each once.
  const fan = useMemo(() => {
    const seen = new Set<string>()
    const out: { art: string | null; subject: string }[] = []
    for (const q of recent) {
      const k = q.art ?? `s:${q.subject}`
      if (seen.has(k)) continue
      seen.add(k)
      out.push({ art: q.art, subject: q.subject })
      if (out.length === 3) break
    }
    return out
  }, [recent])

  return {
    now,
    ready,
    first,
    lead,
    suggestions,
    waiting,
    waitingReady: recall.done && !work.loading && statesReady,
    recent,
    recentReady: papers.done,
    recentFailed: papers.failed,
    gapIds,
    fan,
    kana,
    discardPaused,
    /** Null for a university student, who has no plan. */
    week: isUniversity || !id ? null : { settings: planner.settings, study, work: onPlan, ready: statesReady && planReady },
    /** Home's suggestions are on the student's own class: a class borrowed for one quiz is put back first. */
    toOwnClass: () => {
      if (cls.borrowed) cls.clearBorrow()
    },
  }
}
