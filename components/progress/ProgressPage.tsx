'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { ArrowRight, ClipboardCheck, Download, FileText, LayoutGrid } from 'lucide-react'
import { useAuth } from '@/components/AuthProvider'
import ProductTour from '@/components/studio/ProductTour'
import { buildRack, type RackTray } from '@/lib/studylab/rack'
import { dayOf, nextStepOf, pickSubject, toPapers, topicsOf, type PaperRow, type Period } from './model'
import Overview from './Overview'
import Papers from './Papers'
import ReportCard from './ReportCard'
import './progress.css'

type Tab = 'overview' | 'papers' | 'report'
const TABS: { key: Tab; label: string; Icon: typeof LayoutGrid }[] = [
  { key: 'overview', label: 'Overview', Icon: LayoutGrid },
  { key: 'papers', label: 'Your papers', Icon: FileText },
  { key: 'report', label: 'Report card', Icon: ClipboardCheck },
]
const tabOf = (raw: string | null): Tab => (raw === 'papers' ? 'papers' : raw === 'report' || raw === 'report-card' ? 'report' : 'overview')

/**
 * Progress: one subject at a time (Overview), every paper (Your papers), and a
 * report card to pick, preview and save (Report card). The tab lives in the
 * address (?tab=papers, ?tab=report), so /report-card can open straight on it.
 */
export default function ProgressPage() {
  const { user } = useAuth()
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const tab = tabOf(params.get('tab'))
  const userId = user?.id ?? null

  const [rows, setRows] = useState<PaperRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [trays, setTrays] = useState<RackTray[] | null>(null)
  const [traysFailed, setTraysFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!userId) return
    let live = true
    setError(null)
    setRows(null)
    fetch(`/api/progress?user_id=${encodeURIComponent(userId)}`)
      .then(async (res) => {
        const json = await res.json().catch(() => null)
        if (!live) return
        if (!res.ok || !json?.data) setError(json?.error || 'Your papers didn’t load.')
        else setRows(json.data.papers as PaperRow[])
      })
      .catch(() => live && setError('Your papers didn’t load. Check your connection.'))
    // The topics are the Gap Map's chapters: the same strength Gap Maps shows.
    setTraysFailed(false)
    fetch(`/api/studylab/gap-map?user_id=${encodeURIComponent(userId)}`)
      .then(async (res) => {
        const json = await res.json().catch(() => null)
        if (!live) return
        if (!res.ok || !json?.data) setTraysFailed(true)
        else setTrays(buildRack(json.data.textbooks ?? []))
      })
      .catch(() => live && setTraysFailed(true))
    return () => {
      live = false
    }
  }, [userId, attempt])

  const [today] = useState(() => dayOf(new Date()))
  const papers = useMemo(() => (rows ? toPapers(rows) : []), [rows])
  const [chosen, setChosen] = useState<string | null>(null)
  const subject = useMemo(() => pickSubject(papers, chosen ?? params.get('subject')), [papers, chosen, params])
  const [period, setPeriod] = useState<Period>('month')
  const topicsReady = trays !== null || traysFailed
  const topics = useMemo(() => (subject ? topicsOf(trays, subject) : []), [trays, subject])
  const next = useMemo(() => nextStepOf(papers, subject, topics), [papers, subject, topics])
  const ready = rows !== null && topicsReady

  const setTab = (t: Tab) => {
    const q = new URLSearchParams(params.toString())
    if (t === 'overview') q.delete('tab')
    else q.set('tab', t)
    const s = q.toString()
    router.replace(`${pathname}${s ? `?${s}` : ''}`, { scroll: false })
    scrollRef.current?.scrollTo({ top: 0 })
  }

  // Printing from the Report card tab prints the card alone (see progress.css).
  useEffect(() => {
    if (tab !== 'report') return
    document.documentElement.classList.add('pg-print-rc')
    return () => document.documentElement.classList.remove('pg-print-rc')
  }, [tab])

  const scrollRef = useRef<HTMLDivElement>(null)
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<number | null>(null)
  const say = useCallback((t: string) => {
    setToast(t)
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 2400)
  }, [])
  useEffect(() => () => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
  }, [])

  // The report card tells the floating button whether there is anything to save.
  const [cardCount, setCardCount] = useState(0)
  const savePdf = () => {
    if (cardCount === 0) {
      say('Tick at least one quiz first')
      return
    }
    const was = document.title
    document.title = `Report card – ${user?.name ?? 'StudySquare'}`
    window.print()
    document.title = was
  }

  const firstName = (user?.name ?? '').split(' ')[0] || 'You'

  return (
    <div className="pg-root" data-progress-ready={ready ? '' : undefined}>
      <div className="pg-scroll" ref={scrollRef}>
        <div className="pg-wrap">
          <div className="pg-head">
            <h1>Progress</h1>
            <div
              className="pg-tabs"
              role="tablist"
              aria-label="Progress"
              onKeyDown={(e) => {
                // Arrow keys move between the tabs, as a tab list does.
                if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return
                e.preventDefault()
                const i = TABS.findIndex((t) => t.key === tab)
                const n = e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length
                setTab(TABS[n].key)
                document.getElementById(`pg-tab-${TABS[n].key}`)?.focus()
              }}
            >
              {TABS.map(({ key, label, Icon }) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  id={`pg-tab-${key}`}
                  className="pg-tab"
                  aria-selected={tab === key}
                  aria-controls={`pg-panel-${key}`}
                  tabIndex={tab === key ? 0 : -1}
                  onClick={() => setTab(key)}
                >
                  <Icon className="pg-i" aria-hidden strokeWidth={2.1} />
                  {/* The tour's "Every paper you have sat" step points at this label; written out literally so the tour test can see it. */}
                  {key === 'papers' ? <span data-tour="progress-recent">{label}</span> : <span>{label}</span>}
                </button>
              ))}
            </div>
          </div>

          {error ? (
            <div className="pg-state pg-card" role="alert">
              <p>{error}</p>
              <button type="button" className="pg-again" onClick={() => setAttempt((n) => n + 1)}>
                Try again
              </button>
            </div>
          ) : !ready ? (
            <div className="pg-state" role="status">
              <span className="pg-spin" aria-hidden />
              <p>Loading your progress…</p>
            </div>
          ) : (
            <>
              <section id="pg-panel-overview" role="tabpanel" aria-labelledby="pg-tab-overview" hidden={tab !== 'overview'}>
                <Overview
                  papers={papers}
                  subject={subject}
                  onSubject={setChosen}
                  period={period}
                  onPeriod={setPeriod}
                  topics={topics}
                  topicsFailed={traysFailed}
                  next={next}
                  today={today}
                />
              </section>
              <section id="pg-panel-papers" role="tabpanel" aria-labelledby="pg-tab-papers" hidden={tab !== 'papers'}>
                <Papers papers={papers} today={today} />
              </section>
              <section id="pg-panel-report" role="tabpanel" aria-labelledby="pg-tab-report" hidden={tab !== 'report'}>
                <ReportCard
                  papers={papers}
                  trays={trays}
                  today={today}
                  student={{ name: user?.name || 'Student', firstName, className: user?.class ?? '', studentId: user?.studentId ?? '', gender: user?.gender }}
                  onCount={setCardCount}
                />
              </section>
            </>
          )}
        </div>
      </div>

      {ready && !error && tab === 'overview' && (
        <Link className="pg-fab" href={next.href}>
          <span>{next.button}</span>
          <ArrowRight className="pg-i" aria-hidden />
        </Link>
      )}
      {ready && !error && tab === 'report' && (
        <button type="button" className="pg-fab" onClick={savePdf} title="Print it, or save it as a PDF">
          <span>Save as PDF</span>
          <Download className="pg-i" aria-hidden />
        </button>
      )}
      {toast && (
        <div className="pg-toast" role="status">
          {toast}
        </div>
      )}
      {ready && !error && tab === 'overview' && <ProductTour id="progress" />}
    </div>
  )
}
