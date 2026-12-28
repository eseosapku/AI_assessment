'use client'

import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/components/AuthProvider'
import { loadClasses } from '@/components/practice/ClassPicker'
import { curriculumCards, gradeGroups, sameClass, sameName, switchCurriculum, type CountryClass } from '@/components/practice/classChoice'
import { subjectKey } from '@/components/practice/model'
import { flip, WEEKDAYS } from '@/components/plan/PlanForm'
import { Kana } from '@/components/studylab/kana/Kana'
import type { KanaPose } from '@/lib/studylab/kana/poses'
import { TileBody } from '@/components/studylab/gapmap/Tile'
import { calm } from '@/components/studylab/gapmap/motion'
import { useActiveClass } from '@/lib/hooks/useActiveClass'
import { mergeStates } from '@/lib/hooks/usePracticeCatalog'
import { planChapters, savePlan } from '@/lib/hooks/useStudyPlan'
import { addDays, dayKey, longDay, whenWord } from '@/lib/study-days'
import { buildPlan, MAX_SUBJECTS, planLineParts, type PlanSettings } from '@/lib/study-plan'
import { CURRICULUM_REGISTRY, getCurriculumMeta } from '@/lib/curriculum-registry'
import { classLabel, type ClassChoice } from '@/lib/student-class'
import { firstQuizHref, readyQuizIn } from '@/lib/ready'
import { completeOnboarding } from '@/lib/onboarding'
import { DEFAULT_SETTINGS } from '@/lib/practice/paper'
import type { PracticeBook } from '@/app/api/practice/catalog/route'
import '@/components/studylab/gapmap/gapmap.css'
import s from './welcome.module.css'

/** A save that hasn't answered by now counts as failed, so a stalled connection can't hold the page. */
const SAVE_TIMEOUT_MS = 15000
/** The first check: Practice's ?spread= puts five chapters on the paper, at Practice's usual count. */
const CHECK_QUESTIONS = DEFAULT_SETTINGS.count

type Part = string | { b: string }
type Load<T> = { data: T; loading: boolean; error: boolean }
type Chapter = PracticeBook['chapters'][number]

/**
 * A student's first minute: one page on a wall with the Gap Map's racks. Kana asks which class
 * they are in and answers every choice with a real number from their books; the chosen book's
 * chapters stand on the shelf as the same tiles their Gap Map shows, unglazed until tested.
 * Then the study plan: an exam date, the days they study and the subjects, and every tile on the
 * shelf gets its date. It ends in Practice with the plan's first quiz already set, or, for someone
 * who wants to try it first, the same quiz without a plan. The class is saved (as the shell's class
 * question saves it) on the way out.
 */
export default function WelcomeFlow() {
  const { user } = useAuth()
  const router = useRouter()
  const cls = useActiveClass()
  const country = user?.country ?? null
  const university = user?.educationLevel === 'university'

  // ── the country's classes ──
  const [classes, setClasses] = useState<Load<CountryClass[]>>({ data: [], loading: true, error: false })
  const [classTries, setClassTries] = useState(0)
  useEffect(() => {
    if (university) return
    let live = true
    setClasses((c) => ({ ...c, loading: true, error: false }))
    loadClasses(country)
      .then((data) => {
        if (live) setClasses({ data, loading: false, error: false })
      })
      .catch(() => {
        if (live) setClasses({ data: [], loading: false, error: true })
      })
    return () => {
      live = false
    }
  }, [country, university, classTries])

  // ── the class being looked at: the saved (or likely) one until the student picks ──
  const [draft, setDraft] = useState<ClassChoice>(cls.saved)
  const [touched, setTouched] = useState(false)
  const savedKey = `${cls.saved.className}|${cls.saved.curriculum}`
  useEffect(() => {
    if (!touched) setDraft(cls.saved)
  }, [savedKey]) // eslint-disable-line react-hooks/exhaustive-deps

  // The country's own syllabus first (REB in Rwanda, NERDC in Nigeria), then Cambridge.
  const syllabi = useMemo(() => {
    const everywhere = (n: number) => (CURRICULUM_REGISTRY[n]?.countries === 'all' ? 1 : 0)
    return [...curriculumCards(country, classes.data, [draft.curriculum])].sort((a, b) => everywhere(a.numeric) - everywhere(b.numeric))
  }, [country, classes.data, draft.curriculum])
  const groups = useMemo(() => gradeGroups(country, classes.data, draft.curriculum), [country, classes.data, draft.curriculum])
  const groupAt = Math.max(0, groups.findIndex((g) => g.grades.some((o) => sameName(o.className, draft.className))))
  const [groupPick, setGroupPick] = useState<number | null>(null)
  const group = groups[groupPick ?? groupAt] ?? null

  // ── the class's books ──
  const [books, setBooks] = useState<Load<PracticeBook[]>>({ data: [], loading: true, error: false })
  const [bookTries, setBookTries] = useState(0)
  useEffect(() => {
    if (university) return
    const ctrl = new AbortController()
    setBooks((b) => ({ ...b, loading: true, error: false }))
    fetch(`/api/practice/catalog?class_name=${encodeURIComponent(draft.className)}&curriculum=${draft.curriculum}`, { signal: ctrl.signal })
      .then(async (res) => {
        const json = await res.json().catch(() => null)
        if (!res.ok) throw new Error('books')
        setBooks({ data: Array.isArray(json?.books) ? json.books : [], loading: false, error: false })
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setBooks({ data: [], loading: false, error: true })
      })
    return () => ctrl.abort()
  }, [draft.className, draft.curriculum, university, bookTries])

  // One choice per subject, its fullest book behind it (a class can list a subject's coursebook and
  // workbook, or the same book twice); the student's own subjects first, then the catalog's order.
  const ownSubjects = (user?.subjects ?? []).map((x) => subjectKey(x)).join('|')
  const shelfBooks = useMemo(() => {
    const own = ownSubjects ? ownSubjects.split('|') : []
    const best = new Map<string, { b: PracticeBook; i: number }>()
    books.data.forEach((b, i) => {
      if (!b.chapters.length) return
      const k = subjectKey(b.subject)
      const had = best.get(k)
      if (!had) best.set(k, { b, i })
      else if (b.chapters.length > had.b.chapters.length) best.set(k, { b, i: had.i })
    })
    const rank = (b: PracticeBook) => {
      const i = own.indexOf(subjectKey(b.subject))
      return i < 0 ? own.length : i
    }
    return [...best.values()].sort((x, y) => rank(x.b) - rank(y.b) || x.i - y.i).map((x) => x.b)
  }, [books.data, ownSubjects])
  const bookName = (b: PracticeBook) => b.subject
  const [allSubjects, setAllSubjects] = useState(false)

  const [bookId, setBookId] = useState<number | null>(null)
  const book = shelfBooks.find((b) => b.id === bookId) ?? shelfBooks[0] ?? null
  // Seven subjects to start (one line on a laptop), the chosen one always among them; the rest on request.
  const SHOWN = 7
  const shownBooks = allSubjects || shelfBooks.length <= SHOWN + 1 ? shelfBooks : shelfBooks.filter((b, i) => i < SHOWN || b.id === book?.id)
  const chapters = useMemo(() => (book ? [...book.chapters].sort(byNumber) : []), [book])

  // ── what Kana says ──
  const unitWord = draft.curriculum === 0 ? 'unit' : 'chapter'
  const units = (n: number) => `${n} ${unitWord}${n === 1 ? '' : 's'}`
  const where = `${draft.className} on ${syllabusName(draft)}`
  const first = user?.name?.trim().split(/\s+/)[0] || ''

  // ── the plan: the shelf shows the date of each chapter as it is made ──
  const [step, setStep] = useState<'class' | 'plan'>('class')
  const [today] = useState(() => dayKey())
  const [examDate, setExamDate] = useState<string | null>(null)
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5])
  const [more, setMore] = useState<string[] | null>(null)
  const bookKey = book ? subjectKey(book.subject) : null
  // The book on the shelf leads; with it, the student's own subjects, or the next two when we don't know them, until they choose.
  const planKeys = useMemo(() => {
    if (!bookKey) return []
    const own = ownSubjects ? ownSubjects.split('|') : []
    const keys = shelfBooks.map((b) => subjectKey(b.subject)).filter((k) => k !== bookKey)
    const mine = keys.filter((k) => own.includes(k))
    const extra = more ?? (mine.length ? mine : keys.slice(0, 2))
    return [bookKey, ...extra.filter((k) => k !== bookKey)].slice(0, MAX_SUBJECTS)
  }, [bookKey, ownSubjects, shelfBooks, more])
  const settings = useMemo<PlanSettings | null>(
    () => (days.length && planKeys.length ? { v: 1, examDate, days, subjects: planKeys, startedOn: today } : null),
    [days, planKeys, examDate, today],
  )
  const plan = useMemo(() => {
    if (step !== 'plan' || !settings) return null
    return buildPlan({ settings, chapters: planChapters({ books: mergeStates(books.data, []), trays: [] }, settings.subjects), today })
  }, [step, settings, books.data, today])
  const dates = useMemo(() => {
    const m = new Map<number, string>()
    for (const p of plan?.sessions ?? []) if (p.topicId !== null && !m.has(p.topicId)) m.set(p.topicId, p.day)
    return m
  }, [plan])
  const headRef = useRef<HTMLHeadingElement>(null)
  const turn = (to: 'class' | 'plan') => {
    setStep(to)
    setError(null)
    window.scrollTo({ top: 0 })
    requestAnimationFrame(() => headRef.current?.focus({ preventScroll: true }))
  }

  let line: Part[]
  let pose: KanaPose = 'wave'
  if (university) {
    line = [first ? `Welcome, ${first}. ` : 'Welcome. ', 'Pick a chapter or type any topic, and I’ll write you a quiz on it.']
  } else if (classes.error || books.error) {
    line = ['Your books didn’t load. Check your connection and try again.']
    pose = 'concerned'
  } else if (classes.loading || books.loading) {
    line = [first ? `Hi ${first}. ` : 'Hi. ', 'Let me find your books.']
    pose = 'think'
  } else if (!book) {
    line = ['I don’t have books for ', { b: where }, ' yet. Try a class next to it.']
    pose = 'concerned'
  } else if (step === 'plan') {
    line = plan ? planLineParts(plan, { chapterWord: unitWord }) : ['Pick at least one day.']
    pose = plan?.leftOver ? 'concerned' : examDate ? 'celebrate' : 'happy'
  } else {
    line = [`${where}. That’s `, { b: `${units(chapters.length)} of ${bookName(book)}` }, ', all on your shelf now. Let’s find out which ones you already know.']
    pose = touched ? 'happy' : 'wave'
  }

  // ── leaving ──
  const [leaving, setLeaving] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const unset = (user as { curriculum?: number | null } | null)?.curriculum == null
  const needsSave = !!user && user.role === 'student' && !university && (unset || !sameClass(draft, cls.saved))

  const choose = (next: ClassChoice) => {
    setTouched(true)
    setDraft(next)
    setGroupPick(null)
    setBookId(null)
    setAllSubjects(false)
    setError(null)
  }

  const go = async (to: string, key: string, save: boolean, keep: PlanSettings | null = null) => {
    if (!user?.id || leaving) return
    setLeaving(key)
    setError(null)
    if (save && needsSave) {
      const stop = new AbortController()
      const timer = window.setTimeout(() => stop.abort(), SAVE_TIMEOUT_MS)
      try {
        await cls.makeMine(draft, { signal: stop.signal })
      } catch {
        setError('Your class wasn’t saved. Check your connection and try again.')
        setLeaving(null)
        return
      } finally {
        window.clearTimeout(timer)
      }
    }
    // The plan is kept in this browser as well, so a failed save doesn't hold a new student here.
    if (keep) await savePlan(user.id, keep).catch(() => {})
    await completeOnboarding(user.id)
    router.replace(to)
  }

  // Some chapters have a first quiz written already: it opens at once, where a new one takes a minute.
  const ready = book ? readyQuizIn(books.data.filter((b) => subjectKey(b.subject) === subjectKey(book.subject)).map((b) => b.id)) : null
  const firstQuiz = ready ? firstQuizHref(ready.topicId) : `/practice?spread=${book?.id}`

  const off = !book || !!leaving

  return (
    <div className={s.page}>
      <header className={s.bar}>
        <span className={s.logo}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/home/a/studysquare-mark.svg" width={30} height={30} alt="" />
          StudySquare
        </span>
        <button type="button" className={s.skip} onClick={() => void go('/dashboard', 'skip', false)} disabled={!!leaving}>
          Skip for now
        </button>
      </header>

      <main className={s.main}>
        <section className={`${s.top}${university ? ` ${s.solo}` : ''}`} aria-label="Kana">
          <div className={s.bub} aria-live="polite">
            <p>{line.map((p, i) => (typeof p === 'string' ? <span key={i}>{p}</span> : <b key={i}>{p.b}</b>))}</p>
          </div>
          {!university && <Shelf bookKey={book?.id ?? null} subject={book?.subject ?? ''} chapters={chapters} pose={pose} dates={step === 'plan' ? dates : null} today={today} />}
          {university && (
            <div className={s.kanaSolo} aria-hidden="true">
              <Kana pose="wave" size={132} />
            </div>
          )}
        </section>

        {university ? (
          <section className={s.ask} aria-labelledby="wf-h">
            <h1 id="wf-h" className={s.h}>
              Your first quiz
            </h1>
            <div className={s.doors}>
              <button type="button" className={s.door} onClick={() => void go('/practice', 'go', false)} disabled={!!leaving} aria-busy={leaving === 'go'}>
                Make my first quiz
              </button>
            </div>
          </section>
        ) : step === 'plan' && book ? (
          <section className={s.ask} aria-labelledby="wf-h">
            <h1 id="wf-h" className={s.h} ref={headRef} tabIndex={-1}>
              When are your exams?
            </h1>
            <div className={s.rows}>
              <Row label="First exam" id="wf-date">
                <div className={s.when}>
                  <input type="date" className={s.date} aria-labelledby="wf-date" min={addDays(today, 1)} max={addDays(today, 730)} value={examDate ?? ''} onChange={(e) => setExamDate(e.target.value || null)} />
                  <span className={s.hint}>{examDate ? longDay(examDate, today) : 'Not sure yet? Leave it empty.'}</span>
                </div>
              </Row>
              <Row label="Study days" id="wf-days">
                <div className={s.radios} role="group" aria-labelledby="wf-days">
                  {WEEKDAYS.map(([n, short, long]) => (
                    <button key={n} type="button" className={`${s.chip} ${s.wd}`} aria-pressed={days.includes(n)} aria-label={long} onClick={() => setDays(flip(days, n).sort((a, b) => a - b))}>
                      <b>{short}</b>
                    </button>
                  ))}
                </div>
              </Row>
              <Row label="Subjects" id="wf-subs">
                <div className={s.radios} role="group" aria-labelledby="wf-subs">
                  {shownBooks.map((b) => {
                    const k = subjectKey(b.subject)
                    const on = planKeys.includes(k)
                    const fixed = k === bookKey
                    const full = !on && planKeys.length >= MAX_SUBJECTS
                    return (
                      <button
                        key={b.id}
                        type="button"
                        className={s.chip}
                        aria-pressed={on}
                        aria-disabled={fixed || full || undefined}
                        data-fixed={fixed || undefined}
                        onClick={() => {
                          if (!fixed && !full) setMore(flip(planKeys.filter((x) => x !== bookKey), k))
                        }}
                      >
                        <b>{bookName(b)}</b>
                        <small>{units(b.chapters.length)}</small>
                      </button>
                    )
                  })}
                </div>
                {shownBooks.length < shelfBooks.length && (
                  <button type="button" className={s.more} onClick={() => setAllSubjects(true)}>
                    Show all {shelfBooks.length} subjects
                  </button>
                )}
              </Row>
            </div>
            <div className={s.doors}>
              <button
                type="button"
                className={s.door}
                onClick={() => {
                  if (plan && settings && !leaving) void go(firstQuiz, 'plan', true, settings)
                }}
                aria-disabled={!plan || !!leaving || undefined}
                aria-busy={leaving === 'plan'}
              >
                Start with a {bookName(book)} {ready ? 'quiz' : 'check'} <small>{CHECK_QUESTIONS} questions</small>
              </button>
              <button type="button" className={s.door2} onClick={() => turn('class')} disabled={!!leaving}>
                Back
              </button>
            </div>
            {error ? (
              <p className={s.err} role="alert">
                {error}
              </p>
            ) : (
              <p className={s.fine}>
                {ready ? `Your first quiz is on ${ready.title.charAt(0).toLowerCase()}${ready.title.slice(1)}. After it, your plan moves what you got wrong to the front. You can change it any time.` : <>The check finds which {unitWord}s need work, and your plan moves those to the front. You can change it any time.</>}
              </p>
            )}
          </section>
        ) : (
          <section className={s.ask} aria-labelledby="wf-h">
            <h1 id="wf-h" className={s.h} ref={headRef} tabIndex={-1}>
              Which class are you in?
            </h1>

            {classes.error ? (
              <p className={s.note} role="alert">
                The classes didn’t load.{' '}
                <button type="button" className={s.again} onClick={() => setClassTries((t) => t + 1)}>
                  Try again
                </button>
              </p>
            ) : (
              <div className={s.rows}>
                <Row label="Syllabus" id="wf-syl">
                  {classes.loading ? (
                    <div className={s.radios} aria-hidden="true">
                      <span className={`${s.chip} ${s.sk} ${s.skn}`} />
                      <span className={`${s.chip} ${s.sk} ${s.skn}`} />
                    </div>
                  ) : (
                    <Radios labelledBy="wf-syl" seg>
                      {syllabi.map((c) => (
                        <Radio key={c.numeric} on={c.numeric === draft.curriculum} className={s.segb} onPick={() => choose(switchCurriculum(draft, c.numeric, classes.data))}>
                          {getCurriculumMeta(c.numeric)?.shortLabel ?? c.name}
                        </Radio>
                      ))}
                    </Radios>
                  )}
                </Row>

                <Row
                  label="Class"
                  id="wf-cls"
                  extra={
                    groups.length > 1 ? (
                      <span className={s.bands}>
                        {groups.map((g, i) => (
                          <button key={g.head} type="button" className={s.band} aria-pressed={g === group} onClick={() => setGroupPick(i)}>
                            {g.head}
                          </button>
                        ))}
                      </span>
                    ) : null
                  }
                >
                  {classes.loading ? (
                    <div className={s.radios} aria-hidden="true">
                      {[0, 1, 2, 3, 4, 5].map((i) => (
                        <span key={i} className={`${s.chip} ${s.sk}`} />
                      ))}
                    </div>
                  ) : (
                    <Radios labelledBy="wf-cls">
                      {group?.grades.map((o) => (
                        <Radio
                          key={o.className}
                          on={sameName(o.className, draft.className)}
                          off={!o.has}
                          className={s.chip}
                          label={o.has ? o.label : `${o.label}, no books yet`}
                          onPick={() => choose({ className: o.className, curriculum: draft.curriculum })}
                        >
                          <b>{/^\d+$/.test(o.short) ? `Grade ${o.short}` : o.short}</b>
                          {o.sub && <small>{o.sub}</small>}
                        </Radio>
                      ))}
                    </Radios>
                  )}
                </Row>

                <Row label="Start with" id="wf-sub">
                  {books.error ? (
                    <p className={s.note} role="alert">
                      Your books didn’t load.{' '}
                      <button type="button" className={s.again} onClick={() => setBookTries((t) => t + 1)}>
                        Try again
                      </button>
                    </p>
                  ) : books.loading || classes.loading ? (
                    <div className={s.radios} aria-hidden="true">
                      {[0, 1, 2, 3].map((i) => (
                        <span key={i} className={`${s.chip} ${s.sk} ${s.skw}`} />
                      ))}
                    </div>
                  ) : shelfBooks.length ? (
                    <>
                    <Radios labelledBy="wf-sub">
                      {shownBooks.map((b) => (
                        <Radio
                          key={b.id}
                          on={b.id === book?.id}
                          className={s.chip}
                          label={`${bookName(b)}, ${units(b.chapters.length)}`}
                          onPick={() => {
                            setTouched(true)
                            setBookId(b.id)
                          }}
                        >
                          <b>{bookName(b)}</b>
                          <small>{units(b.chapters.length)}</small>
                        </Radio>
                      ))}
                    </Radios>
                    {shownBooks.length < shelfBooks.length && (
                      <button type="button" className={s.more} onClick={() => setAllSubjects(true)}>
                        Show all {shelfBooks.length} subjects
                      </button>
                    )}
                    </>
                  ) : (
                    <p className={s.note}>No books for this class yet. Try a class next to it.</p>
                  )}
                </Row>
              </div>
            )}

            <div className={s.doors}>
              <button
                type="button"
                className={s.door}
                onClick={() => {
                  if (!off && book) turn('plan')
                }}
                aria-disabled={off || undefined}
              >
                Make my study plan
              </button>
              <button
                type="button"
                className={s.door2}
                onClick={() => {
                  if (!off && book) void go(firstQuiz, 'check', true)
                }}
                aria-disabled={off || undefined}
                aria-busy={leaving === 'check'}
              >
                Just try a quiz
              </button>
            </div>
            {error ? (
              <p className={s.err} role="alert">
                {error}
              </p>
            ) : (
              book && (
                <p className={s.fine}>
                  Your plan, two quizzes and a full lesson with Kana are free. No card needed.
                  {needsSave ? ` We’ll save ${where} as your class; you can change it in Settings.` : ''}
                </p>
              )
            )}
          </section>
        )}
      </main>
    </div>
  )
}

/** The wall alone, while the account is still being read: the page stands on it, so nothing flashes. */
export function WelcomeWall() {
  return <div className={s.page} aria-busy="true" />
}

/** "REB", "Cambridge IGCSE", "NERDC": the syllabus as Kana says it. */
function syllabusName(c: ClassChoice): string {
  const label = classLabel(c).split(' · ')[1] ?? ''
  return label.replace(/\s*\(S\d\)$/, '') || getCurriculumMeta(c.curriculum)?.shortLabel || ''
}

/** "Today", "Tomorrow", else "12 Mar": it has to fit on a tile. */
function dateTag(day: string, today: string): string {
  const w = whenWord(day, today)
  if (w === 'today' || w === 'tomorrow') return w.charAt(0).toUpperCase() + w.slice(1)
  const [d, m] = longDay(day).split(' ')
  return `${d} ${m.slice(0, 3)}`
}

const byNumber = (a: Chapter, b: Chapter) => (a.number ?? 1e9) - (b.number ?? 1e9)

function Row({ label, id, extra, children }: { label: string; id: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <div className={s.row}>
      <div className={s.lab}>
        <span id={id}>{label}</span>
        {extra}
      </div>
      <div className={s.val}>{children}</div>
    </div>
  )
}

/** Arrow keys, Home and End move through a radio group and choose, as radios do. Options that are off are skipped. */
function radioKeys(e: KeyboardEvent<HTMLElement>) {
  const step: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }
  const opts = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=radio]:not([aria-disabled=true])'))
  if (!opts.length) return
  const at = opts.indexOf(document.activeElement as HTMLButtonElement)
  let to: number
  if (e.key in step) to = at < 0 ? 0 : (at + step[e.key] + opts.length) % opts.length
  else if (e.key === 'Home') to = 0
  else if (e.key === 'End') to = opts.length - 1
  else return
  e.preventDefault()
  opts[to].focus()
  opts[to].click()
}

function Radios({ labelledBy, seg = false, children }: { labelledBy: string; seg?: boolean; children: ReactNode }) {
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className={seg ? s.seg : s.radios} onKeyDown={radioKeys}>
      {children}
    </div>
  )
}

function Radio({ on, off = false, className, label, onPick, children }: { on: boolean; off?: boolean; className: string; label?: string; onPick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      aria-disabled={off || undefined}
      aria-label={label}
      tabIndex={on ? 0 : -1}
      className={className}
      onClick={() => {
        if (!off && !on) onPick()
      }}
    >
      {children}
    </button>
  )
}

/**
 * The shelf: Kana at the end of the top rack, then the book's chapters as Gap Map tiles in oak
 * racks, in book order, one rack up to twelve chapters and two for a longer book. Unglazed, because
 * nothing is tested yet. A new book's tiles arrive one after another (not with reduced motion).
 */
function Shelf({ bookKey, subject, chapters, pose, dates, today }: { bookKey: number | null; subject: string; chapters: Chapter[]; pose: KanaPose; dates: Map<number, string> | null; today: string }) {
  const [moving] = useState(() => !calm())
  const empty = chapters.length === 0
  // One rack up to twelve chapters, two after that, so the question below stays in view.
  const rows = chapters.length > 12 ? 2 : 1
  const per = empty ? 8 : Math.ceil(chapters.length / rows)
  const split = empty ? [null] : Array.from({ length: rows }, (_, r) => chapters.slice(r * per, (r + 1) * per))

  return (
    <div className={`gm ${s.shelf}`} style={{ '--k': per } as CSSProperties}>
      {split.map((row, r) => (
        <div key={`${bookKey ?? 'wait'}-${r}`} className={s.rack}>
          <i className="gm-board" aria-hidden="true">
            <i className="gm-rail" />
          </i>
          {r === 0 && (
            <span className={s.kana} aria-hidden="true">
              <Kana pose={pose} size={106} />
            </span>
          )}
          <ol className={s.tiles} aria-label={empty ? undefined : `${subject}, in book order`}>
            {row
              ? row.map((c, i) => (
                  <li key={c.id} className={`gm-t s-none ${s.t}${moving ? ` ${s.arrive}` : ''}`} style={{ '--i': r * per + i } as CSSProperties}>
                    <span className="gm-slot" aria-hidden="true">
                      <span className="gm-well" />
                      <span className="gm-lift">
                        <TileBody chapter={{ art: c.art, ownTopic: false }} subject={subject} state="none" />
                      </span>
                    </span>
                    {dates && dates.get(c.id) && <span className={s.on}>{dateTag(dates.get(c.id) as string, today)}</span>}
                    <span className="gm-nm">{c.name}</span>
                  </li>
                ))
              : Array.from({ length: per }, (_, i) => (
                  <li key={i} className={`gm-t s-none ${s.t}`} aria-hidden="true">
                    <span className="gm-slot">
                      <span className="gm-well" />
                    </span>
                    <span className="gm-nm" />
                  </li>
                ))}
          </ol>
        </div>
      ))}
    </div>
  )
}
