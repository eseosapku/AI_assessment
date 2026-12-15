'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { BookOpen } from 'lucide-react'
import { useAuth } from '@/components/AuthProvider'
import ProductTour from '@/components/studio/ProductTour'
import { Kana } from '@/components/studylab/kana/Kana'
import { useActiveClass } from '@/lib/hooks/useActiveClass'
import { usePracticeCatalog, type CatalogBook, type CatalogChapter } from '@/lib/hooks/usePracticeCatalog'
import { classLabel, type ClassChoice } from '@/lib/student-class'
import { buildPayload, type Paper as PaperModel } from '@/lib/practice/paper'
import { slugForTextbookCurriculum } from '@/lib/curriculum-registry'
import { normalizeCountry } from '@/lib/countries'
import ChapterGrid from './ChapterGrid'
import { ClassButton, ClassNote, ClassPopover } from './ClassPicker'
import { classNote, sameClass } from './classChoice'
import ClassWork, { classView, useClassWork } from './ClassWork'
import NotesOrPdf, { notesView, useNotesOrPdf } from './NotesOrPdf'
import Paper, { type PaperView } from './Paper'
import PastPapers, { pastView } from './PastPapers'
import SubjectBar from './SubjectBar'
import TypeTopic, { typeView, useTypeTopic } from './TypeTopic'
import { fly } from './fly'
import { Tab, WAYS, type Way } from './Ways'
import { usePracticePaper } from './usePracticePaper'
import { useQuizWriter } from './useQuizWriter'
import { dueWords, findChapters, kanaLine, mixBook, mixPicks, paperMeta, paperShown, subjectKey, subjectsOf, spreadPicks, summarise, topSubjects, type Line, type WaySay } from './model'
import './practice.css'

/** The same model FlowForm writes with. */
const AI_MODEL = 'amazon.nova-lite-v1:0'
function useMedia(query: string): boolean {
  const [on, setOn] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const sync = () => setOn(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [query])
  return on
}

export default function PracticeBuilder() {
  const { user } = useAuth()
  const router = useRouter()
  const params = useSearchParams()
  // One instance owns the class; children get it as props (Task 2's note: each instance keeps its own borrowed class).
  const cls = useActiveClass()
  const { active, saved } = cls
  // Borrowed means another class than the student's own is showing, just for this quiz.
  const borrowed = cls.borrowed && !sameClass(active, saved)
  const catalog = usePracticeCatalog(active, user?.id)
  const writer = useQuizWriter()
  const [nudge, setNudge] = useState(false)
  const onChange = useCallback(() => {
    if (writer.phase !== 'idle') writer.reset()
    writer.setError(null)
    setNudge(false)
  }, [writer])
  const pp = usePracticePaper(onChange)

  // ?way=type|notes|past|class opens on that way in.
  const [way, setWay] = useState<Way>(() => {
    const w = params.get('way')
    return WAYS.find(([k]) => k === w)?.[0] ?? 'syllabus'
  })
  // While a quiz is written nothing can change it: the other ways can't be opened and their inputs are read-only.
  const busy = writer.phase === 'writing'
  // The other ways in keep what was typed while another is open. Past papers' form mounts when first opened.
  const typed = useTypeTopic(catalog.books, onChange)
  const notes = useNotesOrPdf(onChange, busy)
  const work = useClassWork(user ? { id: user.id, email: user.email, studentId: user.studentId } : null, way === 'class')
  const [seenPast, setSeenPast] = useState(way === 'past')
  // The paper as it was when Create was pressed, and what was sent: shown until the page is idle again.
  const [sent, setSent] = useState<{ view: PaperView; payload: Record<string, unknown> } | null>(null)
  const [viewBookId, setViewBookId] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const phone = useMedia('(max-width: 900px)')
  const tall = useMedia('(min-height: 920px)')
  const paperRef = useRef<HTMLDivElement>(null)
  const flyFrom = useRef<{ el: HTMLElement; id: number } | null>(null)

  const books = catalog.books
  const subjects = useMemo(() => subjectsOf(books), [books])
  const profileSubjects = Array.isArray(user?.subjects) ? user.subjects : []
  const top = useMemo(() => topSubjects(subjects, profileSubjects), [subjects, profileSubjects.join('|')]) // eslint-disable-line react-hooks/exhaustive-deps
  const subjectOfBook = useCallback((id: number) => subjects.find((s) => s.books.some((b) => b.id === id)) ?? null, [subjects])
  const lines = pp.paper.lines
  const paperBook = lines[0] ? books.find((b) => b.id === lines[0].bookId) ?? null : null
  const firstSubject = subjects.find((s) => s.key === top[0]) ?? subjects[0] ?? null
  const viewBook = books.find((b) => b.id === viewBookId) ?? paperBook ?? firstSubject?.books[0] ?? null
  const viewSubject = viewBook ? subjectOfBook(viewBook.id) : null
  const hits = useMemo(() => findChapters(books, query), [books, query])

  // A new class brings new books: nothing from the old ones stays in view or on the paper (the paper says
  // so), a typed topic's match from them comes off, and a quiz written for the old class is dropped.
  const classKey = `${active.className}|${active.curriculum}`
  const lastClass = useRef(classKey)
  const [cleared, setCleared] = useState(false)
  useEffect(() => {
    if (lastClass.current === classKey) return
    lastClass.current = classKey
    setViewBookId(null)
    setQuery('')
    setCleared(pp.paper.lines.length > 0)
    pp.clear()
    typed.resetPick()
    onChange()
  }, [classKey, pp, typed, onChange])
  useEffect(() => {
    if (lines.length) setCleared(false)
  }, [lines.length])

  // The class picker, and the note with Undo after a change. Undo puts back the class shown and the class saved.
  const [picking, setPicking] = useState(false)
  const clsBtn = useRef<HTMLButtonElement>(null)
  // While "Make it my class" saves, nothing closes the picker (a click outside, Escape, the button):
  // a failure must stay in view, not vanish with it.
  const savingClass = useRef(false)
  const closePicker = useCallback((refocus: boolean) => {
    if (savingClass.current) return
    setPicking(false)
    if (refocus) requestAnimationFrame(() => clsBtn.current?.focus({ preventScroll: true }))
  }, [])
  const [clsNote, setClsNote] = useState<{ line: Line; undo: () => Promise<void> | void } | null>(null)
  const [undoing, setUndoing] = useState(false)
  const was = () => ({ active, saved, borrowed, savedName: user?.class || saved.className })
  const putBack = (w: ReturnType<typeof was>) => (w.borrowed ? cls.borrow(w.active) : cls.clearBorrow())
  const onBorrow = (c: ClassChoice) => {
    const w = was()
    const home = sameClass(c, saved)
    if (home) cls.clearBorrow()
    else cls.borrow(c)
    closePicker(true)
    setClsNote({ line: classNote(home ? 'back' : 'borrow', c, saved), undo: () => putBack(w) })
  }
  const onBack = () => {
    const w = was()
    cls.clearBorrow()
    closePicker(true)
    setClsNote({ line: classNote('back', saved, saved), undo: () => putBack(w) })
  }
  /** Saves the class on the profile. A failure rejects: the picker says so, and a borrowed class stays borrowed. */
  const onMakeMine = async (c: ClassChoice) => {
    const w = was()
    savingClass.current = true
    try {
      await cls.makeMine(c)
    } finally {
      savingClass.current = false
    }
    closePicker(true)
    setClsNote({
      line: classNote('mine', c, saved),
      undo: async () => {
        await cls.makeMine({ className: w.savedName, curriculum: w.saved.curriculum })
        if (w.borrowed) cls.borrow(w.active)
      },
    })
  }
  const onUndo = async () => {
    const n = clsNote
    if (!n || undoing) return
    setUndoing(true)
    try {
      await n.undo()
      setClsNote(null)
      clsBtn.current?.focus({ preventScroll: true })
    } catch {
      setClsNote({ line: classNote('failed', saved, saved), undo: n.undo })
    } finally {
      setUndoing(false)
    }
  }
  // Once a quiz is being written the class is settled for it: the note goes, so its Undo can't drop the run.
  useEffect(() => {
    if (busy) setClsNote(null)
  }, [busy])
  // The note sits at the top of the grid: on the syllabus way under the book's heading (its Gaps first and
  // Mix my gaps stay usable), so never over the subject chips; under the chips while the books load.
  const bodyRef = useRef<HTMLDivElement>(null)
  const [noteTop, setNoteTop] = useState(6)
  useLayoutEffect(() => {
    if (!clsNote) return
    const measure = () => {
      const body = bodyRef.current
      if (!body) return
      const panel = way === 'syllabus' ? body.querySelector<HTMLElement>('#pb-panel-syllabus') : null
      const above = panel?.querySelector<HTMLElement>('.pb-th') ?? panel?.querySelector<HTMLElement>('.pb-sbar') ?? null
      setNoteTop(above ? Math.round(above.getBoundingClientRect().bottom - body.getBoundingClientRect().top) + 6 : 6)
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [clsNote, way, catalog.loading, books])

  // Home's links: ?chapter=<topicId>&textbook=<bookId> puts that chapter on the paper with its parts open;
  // ?mix=<subject> puts up to five of that subject's gaps on it. Applied once: a chapter as soon as the
  // books are in, a mix once the Gap Maps states are in too (it needs them to know the gaps).
  const applied = useRef(false)
  useEffect(() => {
    if (applied.current || catalog.loading || !books.length) return
    const chapterId = Number(params.get('chapter'))
    const textbookId = Number(params.get('textbook'))
    const mix = params.get('mix')
    // ?spread=<bookId>: the first-time setup's "Check what I already know", chapters from across the book.
    const spreadId = Number(params.get('spread'))
    if (!chapterId && !mix && !spreadId) return
    if (!chapterId && !spreadId && catalog.statesLoading) return
    applied.current = true
    if (chapterId) {
      const has = (b: CatalogBook) => b.chapters.some((c) => c.id === chapterId)
      const book = books.find((b) => b.id === textbookId && has(b)) ?? books.find(has)
      const chapter = book?.chapters.find((c) => c.id === chapterId)
      if (book && chapter) {
        setViewBookId(book.id)
        pp.pick(book, chapter, true)
      }
    } else if (spreadId) {
      const book = books.find((b) => b.id === spreadId)
      if (book && book.chapters.length) {
        setViewBookId(book.id)
        pp.replaceWith(book, spreadPicks(book.chapters))
      }
    } else if (mix) {
      const s = subjects.find((x) => x.key === subjectKey(mix))
      const book = s ? mixBook(s) : null
      if (book) {
        setViewBookId(book.id)
        pp.replaceWith(book, mixPicks(book))
      }
    }
    const keepWay = params.get('way')
    router.replace(keepWay && WAYS.some(([k]) => k === keepWay) ? `/practice?way=${keepWay}` : '/practice', { scroll: false })
  }, [catalog.loading, catalog.statesLoading, books, subjects, params, pp, router])

  // The fly runs once the new line is on the paper.
  useLayoutEffect(() => {
    const f = flyFrom.current
    flyFrom.current = null
    if (f) fly(f.el, paperRef.current, f.id)
  }, [lines])

  const onPick = (book: CatalogBook, chapter: CatalogChapter, el: HTMLElement) => {
    const searching = query.trim().length > 0
    if (pp.pick(book, chapter, !searching) === 'added') flyFrom.current = { el, id: chapter.id }
  }
  const onSubject = (key: string) => {
    const s = subjects.find((x) => x.key === key)
    if (!s) return
    setViewBookId((s.books.find((b) => b.id === paperBook?.id) ?? s.books[0]).id)
    setQuery('')
    pp.setOpenId(null)
  }
  const onMix = () => {
    if (!viewBook) return
    const picks = mixPicks(viewBook)
    pp.replaceWith(viewBook, picks)
    const first = picks[0] && document.querySelector<HTMLElement>(`.pb-tc[data-chapter="${picks[0].id}"]`)
    if (first) flyFrom.current = { el: first, id: picks[0].id }
  }

  const clsName = classLabel(active).split(' · ')[0]
  const view: PaperView = way === 'syllabus'
    ? {
        kind: pp.note ?? (cleared ? `New paper for ${classLabel(active)}` : 'Practice quiz'),
        title: (paperBook ?? viewBook)?.subject ?? 'Your quiz',
        ghost: !paperBook && !viewBook,
        meta: (() => {
          const b = paperBook ?? viewBook
          return b ? paperMeta(active.className, b, (subjectOfBook(b.id)?.books.length ?? 1) > 1) : classLabel(active)
        })(),
        lines,
        empty: 'Tap a chapter to put it on your paper',
        ok: lines.length > 0,
      }
    : way === 'type' ? typeView(typed, active.className)
    : way === 'notes' ? notesView(notes)
    : way === 'past' ? pastView(classLabel(active))
    : classView(work, books)

  // What goes to the writer for the way that is open; null when that way writes nothing here.
  const settings = pp.paper.settings
  const paperFor = (): PaperModel | null => {
    if (way === 'syllabus') return pp.paper
    if (way === 'type') return typed.line ? { lines: [typed.line], settings } : typed.custom ? { lines: [], settings, custom: typed.custom } : null
    if (way === 'notes') return notes.custom ? { lines: [], settings, custom: notes.custom } : null
    return null
  }

  const other: WaySay | undefined =
    way === 'type'
      ? {
          way,
          q: typed.q,
          pick: typed.pick ? { name: typed.pick.chapterName, subject: typed.pick.subject, mine: typed.pick.mine, from: typed.pick.from } : null,
          scope: typed.scope && typed.scope.scope.focusAreas.length ? { topic: typed.scope.scope.topic, areas: typed.scope.scope.focusAreas.length, picked: typed.areas } : null,
        }
      : way === 'notes'
        ? { way, len: notes.notes.length, pdf: notes.pdf ? { figures: notes.pdf.figures.length } : null, busy: notes.reading, error: !!notes.error }
        : way === 'past'
          ? { way }
          : way === 'class'
            ? { way, loading: work.loading, classes: work.classes.length, work: work.work.length, toDo: work.toDo, pick: work.pick ? { title: work.pick.title, due: dueWords(work.pick.deadline), closed: work.pick.closed } : null }
            : undefined

  const summary = writer.phase === 'ready' ? summarise(writer.data, pp.paper.settings) : null
  const say = kanaLine({
    other,
    way,
    phase: writer.phase,
    lines,
    open: lines.find((l) => l.chapterId === pp.openId) ?? null,
    note: pp.note,
    nudge,
    error: writer.error,
    firstName: user?.name?.split(' ')[0] ?? 'there',
    hasResults: catalog.hasResults,
    typicalSeconds: writer.typical,
    marks: summary?.marks ?? 0,
    noBooks: !catalog.loading && !books.length,
    cleared,
    borrowed: borrowed ? classLabel(active) : null,
  })

  const onGo = () => {
    if (writer.phase === 'writing') return
    if (writer.phase === 'ready') {
      sessionStorage.setItem('currentAssessment', JSON.stringify(writer.data))
      router.push('/assessment')
      return
    }
    // Class work is already written: Start opens the teacher's quiz.
    if (way === 'class') {
      if (work.pick?.canStart) router.push(`/assessment?assignment=${encodeURIComponent(work.pick.id)}`)
      else setNudge(true)
      return
    }
    const paper = paperFor()
    if (!view.ok || !paper || !user?.id) {
      setNudge(true)
      return
    }
    let payload: Record<string, unknown>
    try {
      payload = buildPayload(paper, {
        userId: user.id,
        classChoice: active,
        curriculumSlug: slugForTextbookCurriculum(active.curriculum, normalizeCountry(user.country)),
        aiModel: AI_MODEL,
      })
    } catch {
      setNudge(true)
      return
    }
    // Freeze the paper: a lookup that lands after this can't make it describe another quiz.
    setSent({ view, payload })
    if (way === 'type') typed.freeze()
    if (way === 'notes') notes.freeze()
    void writer.write(payload)
  }

  /** Open another way in. Never while writing; a written quiz waiting to start is dropped, as any change drops it. */
  const openWay = (k: Way) => {
    if (busy || k === way) return
    if (writer.phase === 'ready') writer.reset()
    writer.setError(null)
    setNudge(false)
    setWay(k)
    if (k === 'past') setSeenPast(true)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    if (pp.openId !== null && way === 'syllabus') {
      const id = pp.openId
      pp.setOpenId(null)
      document.querySelector<HTMLElement>(`.pb-tc[data-chapter="${id}"]`)?.focus()
    } else if (sheetOpen) setSheetOpen(false)
  }
  const onWaysKey = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    e.preventDefault()
    if (busy) return
    const i = WAYS.findIndex(([k]) => k === way)
    const next = WAYS[(i + step + WAYS.length) % WAYS.length][0]
    openWay(next)
    requestAnimationFrame(() => document.getElementById(`pb-tab-${next}`)?.focus())
  }

  if (user?.role === 'teacher') return null
  const tab = { way, onSelect: openWay, locked: busy }

  return (
    <div className="pb" data-way={way} onKeyDown={onKeyDown}>
      <h1 className="sr-only">Practice</h1>
      <div className="pb-l">
        <header className="pb-ph">
          <p className="pb-ph-h" aria-hidden="true">Practice</p>
          <div className="pb-ways" role="tablist" aria-label="Ways to make a quiz" onKeyDown={onWaysKey}>
            <Tab k="syllabus" {...tab} />
            <Tab k="type" {...tab} data-tour="practice-custom" />
            <Tab k="notes" {...tab} />
            <span className="pb-way-grp" role="presentation" data-tour="practice-modes">
              <Tab k="past" {...tab} />
              <Tab k="class" {...tab} badge={work.toDo ? { n: work.toDo, words: 'to do' } : undefined} />
            </span>
          </div>
          <ClassButton
            choice={active}
            borrowed={borrowed}
            open={picking}
            locked={busy}
            onOpen={() => (picking ? closePicker(false) : setPicking(true))}
            buttonRef={clsBtn}
            country={user?.country}
          />
          {picking && (
            <ClassPopover
              anchor={clsBtn}
              onClose={closePicker}
              country={user?.country}
              active={active}
              saved={saved}
              borrowed={borrowed}
              onBorrow={onBorrow}
              onMakeMine={onMakeMine}
              onBack={onBack}
            />
          )}
        </header>
        <div className="pb-body" ref={bodyRef}>
          <div className="pb-cznote-at" aria-live="polite" style={{ top: noteTop }}>
            {clsNote && <ClassNote line={clsNote.line} busy={undoing} wait={catalog.loading} onUndo={onUndo} onDone={() => setClsNote(null)} />}
          </div>
          <div
            id="pb-panel-syllabus"
            role="tabpanel"
            aria-labelledby="pb-tab-syllabus"
            className="pb-syl"
            data-tour="practice-build"
            hidden={way !== 'syllabus'}
          >
            {catalog.loading ? (
              <p className="pb-loading" role="status">Loading your books{'…'}</p>
            ) : catalog.error || !viewBook || !viewSubject ? (
              <div className="pb-soon">
                <div>
                  <BookOpen aria-hidden="true" />
                  <h2>{catalog.error ? 'Your books did not load' : `No books for ${classLabel(active)} yet`}</h2>
                  <p>{catalog.error ? 'Check your connection and open Practice again.' : <><button type="button" className="pb-lnk" onClick={() => openWay('type')}>Type a topic</button> makes a quiz on anything.</>}</p>
                </div>
              </div>
            ) : (
              <>
                <SubjectBar
                  subjects={subjects}
                  top={top}
                  current={viewSubject.key}
                  paperSubject={paperBook ? subjectKey(paperBook.subject) : null}
                  onSubject={onSubject}
                  query={query}
                  onQuery={(q) => { setQuery(q); pp.setOpenId(null) }}
                  bookCount={books.length}
                />
                <ChapterGrid
                  subject={viewSubject}
                  book={viewBook}
                  onBook={(id) => { setViewBookId(id); pp.setOpenId(null) }}
                  query={query}
                  hits={hits}
                  onClearQuery={() => setQuery('')}
                  onTypeTopic={() => openWay('type')}
                  sort={sort}
                  onSort={() => setSort((x) => !x)}
                  onMix={onMix}
                  lines={lines}
                  openId={pp.openId}
                  parts={pp.parts}
                  onPick={onPick}
                  onPart={pp.part}
                  onUnpick={pp.unpick}
                  onDone={() => pp.setOpenId(null)}
                />
              </>
            )}
          </div>
          <div id="pb-panel-type" role="tabpanel" aria-labelledby="pb-tab-type" className="pb-pane" hidden={way !== 'type'}>
            <TypeTopic t={typed} books={books} lead={firstSubject?.books[0] ?? null} classShort={clsName} busy={busy} onSubmit={onGo} />
          </div>
          <div id="pb-panel-notes" role="tabpanel" aria-labelledby="pb-tab-notes" className="pb-pane" hidden={way !== 'notes'}>
            <NotesOrPdf n={notes} busy={busy} />
          </div>
          <div id="pb-panel-past" role="tabpanel" aria-labelledby="pb-tab-past" className="pb-pane" hidden={way !== 'past'}>
            {seenPast && <PastPapers />}
          </div>
          <div id="pb-panel-class" role="tabpanel" aria-labelledby="pb-tab-class" className="pb-pane" hidden={way !== 'class'}>
            <ClassWork c={work} books={books} busy={busy} />
          </div>
        </div>
      </div>
      <aside className="pb-r pb-paperbar" aria-label="Your paper">
        <div className="pb-say">
          <p className="pb-bub" aria-live="polite">
            {say.line.map((part, i) => (typeof part === 'string' ? <span key={i}>{part}</span> : <b key={i}>{part.b}</b>))}
          </p>
          <span className="pb-perch" aria-hidden="true"><Kana pose={say.pose} size={58} /></span>
        </div>
        <Paper
          ref={paperRef}
          view={paperShown(view, sent?.view ?? null, writer.phase)}
          settings={pp.paper.settings}
          onStyle={pp.setStyle}
          onSet={pp.set}
          phase={writer.phase}
          progressPct={writer.progress.pct}
          progressMessage={writer.progress.message}
          announce={writer.announce}
          typicalSeconds={writer.typical}
          summary={summary}
          error={writer.error}
          maxLines={tall ? 3 : 2}
          phone={phone}
          open={sheetOpen}
          onToggle={() => setSheetOpen((o) => !o)}
          onUnpick={way === 'type' ? typed.unpick : pp.unpick}
          onGo={onGo}
          onReopts={writer.reset}
        />
      </aside>
      <ProductTour id="practice" />
    </div>
  )
}
