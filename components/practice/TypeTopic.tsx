'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, Check, Search, Sparkles } from 'lucide-react'
import type { TopicMatch } from '@/app/api/quiz-topic/match/route'
import { TOPIC_MAX_LENGTH, isUsableTopic, normalizeTopic, sanitizeScope, type QuizScope } from '@/lib/quiz-topic'
import type { CatalogBook, CatalogChapter } from '@/lib/hooks/usePracticeCatalog'
import type { CustomSource, PaperLine } from '@/lib/practice/paper'
import { familyFor } from '@/lib/studylab/subjectFamily'
import { autoPick, chapterHit, hitLine, hitWhere, sideChapters, topicHits, type TopicHit } from './model'
import type { PaperView } from './Paper'
import { PbTile } from './Tiles'

/** Something to type, for an empty box. School topics and a couple from outside school: any topic works. */
const IDEAS = ['Photosynthesis', 'Volcanoes', 'Fractions', 'The French Revolution', 'How vaccines work', 'Compound interest']

type Scoped = { key: string; scope: QuizScope; degraded: boolean }
type Choice = { mode: 'auto' | 'picked' | 'none'; hit: TopicHit | null }

/**
 * Type a topic. What is typed is matched to the class's books as it is typed
 * (chapter names here, and /api/quiz-topic/match for shared words and parts);
 * the best match in the class's own books goes on the paper, as tapping its
 * chapter would. With no match, or with the match taken off, it is a topic of
 * its own: /api/quiz-topic/scope names it and finds its parts, and the student
 * can narrow it to some of them. Every edit calls `onEdit` first.
 */
export function useTypeTopic(books: CatalogBook[], onEdit: () => void) {
  const [q, setQState] = useState('')
  const [server, setServer] = useState<{ q: string; matches: TopicMatch[] }>({ q: '', matches: [] })
  const [choice, setChoice] = useState<Choice>({ mode: 'auto', hit: null })
  const [scoped, setScoped] = useState<Scoped | null>(null)
  const [scoping, setScoping] = useState(false)
  const [areas, setAreas] = useState<string[]>([])
  const cache = useRef(new Map<string, Scoped>())
  // The phrase a quiz was last sent with. Lookups that come back for it are dropped, so nothing moves under a run.
  const frozen = useRef<string | null>(null)
  const edit = useRef(onEdit)
  edit.current = onEdit
  /** A change by the student: a new paper, so lookups count again. */
  const change = () => {
    frozen.current = null
    edit.current()
  }

  const typed = normalizeTopic(q)
  const usable = isUsableTopic(typed)
  // A phrase already sent counts as settled: its late lookups are dropped, and the panel says what the paper says.
  const settled = !usable || server.q === typed || frozen.current === typed
  const hits = useMemo(() => (usable ? topicHits(books, typed, server.q === typed ? server.matches : []) : []), [books, typed, usable, server])
  // The best match goes on by itself where the phrase starts a word of it (autoPick); a match the student took off stays off.
  const pick = choice.mode === 'picked' ? choice.hit : choice.mode === 'auto' ? autoPick(hits, typed) : null
  const pickRef = useRef(pick)
  pickRef.current = pick
  const key = `topic:${typed.toLowerCase()}`
  const scope = !pick && scoped?.key === key ? scoped : null

  // Debounced, and an offer only: a slow or failed lookup leaves the typed topic working.
  useEffect(() => {
    if (!usable) return
    let cancelled = false
    const t = window.setTimeout(async () => {
      try {
        const res = await fetch('/api/quiz-topic/match', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ topic: typed }) })
        const json = await res.json().catch(() => ({}))
        if (!cancelled && frozen.current !== typed) setServer({ q: typed, matches: res.ok && Array.isArray(json?.matches) ? json.matches : [] })
      } catch {
        if (!cancelled && frozen.current !== typed) setServer({ q: typed, matches: [] })
      }
    }, 400)
    return () => {
      cancelled = true
      window.clearTimeout(t)
    }
  }, [typed, usable])

  // A topic of its own is scoped once the matches are in and none is on the paper. Each topic once.
  const pickKey = pick?.key ?? ''
  useEffect(() => {
    if (!usable || !settled || pickKey || frozen.current === typed) {
      setScoping(false)
      return
    }
    const known = cache.current.get(key)
    if (known) {
      setScoped(known)
      setScoping(false)
      return
    }
    let cancelled = false
    setScoping(true)
    const t = window.setTimeout(async () => {
      if (frozen.current === typed) {
        setScoping(false)
        return
      }
      let next: Scoped
      try {
        const res = await fetch('/api/quiz-topic/scope', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ topic: typed }) })
        const data = await res.json().catch(() => ({}))
        next = { key, scope: sanitizeScope(data?.scope, typed), degraded: !res.ok || data?.degraded === true }
      } catch {
        next = { key, scope: sanitizeScope(null, typed), degraded: true }
      }
      if (cancelled) return
      setScoping(false)
      // Late for a phrase already sent: the quiz was written without it, so the paper keeps saying so.
      if (frozen.current === typed) return
      if (!next.degraded) cache.current.set(key, next)
      setScoped(next)
    }, 700)
    return () => {
      cancelled = true
      window.clearTimeout(t)
    }
  }, [key, typed, usable, settled, pickKey])

  const setQ = useCallback((v: string) => {
    change()
    setQState(v.slice(0, TOPIC_MAX_LENGTH))
    setChoice({ mode: 'auto', hit: null })
    setAreas([])
  }, [])
  /** Tap a match: it goes on the paper; tapped again, it comes off and the topic is its own. */
  const toggle = useCallback((h: TopicHit) => {
    change()
    setChoice(pick?.key === h.key ? { mode: 'none', hit: null } : { mode: 'picked', hit: h })
  }, [pick?.key])
  const unpick = useCallback(() => {
    change()
    setChoice({ mode: 'none', hit: null })
  }, [])
  /** One of the student's gaps, from the side: typed in and on the paper. */
  const chooseChapter = useCallback((book: CatalogBook, chapter: CatalogChapter) => {
    change()
    setQState(chapter.name)
    setChoice({ mode: 'picked', hit: chapterHit(book, chapter) })
    setAreas([])
  }, [])
  /** A part of a big topic (null: all of it). Several can be picked. */
  const toggleArea = useCallback((a: string | null) => {
    change()
    setAreas((prev) => (a === null ? [] : prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]))
  }, [])

  /**
   * Create was pressed with this phrase: the automatic pick becomes a fixed one, so a match that
   * arrives later can't move it, and lookups still out for the phrase are dropped (above).
   */
  const freeze = useCallback(() => {
    frozen.current = typed
    const at = pickRef.current
    setChoice((c) => (c.mode !== 'auto' ? c : at ? { mode: 'picked', hit: at } : { mode: 'none', hit: null }))
    setScoping(false)
  }, [typed])

  /**
   * Another class: a match picked from the old class's books comes off, and the phrase is matched
   * again in the new ones (an automatic pick follows the books by itself). A topic of its own stays.
   */
  const resetPick = useCallback(() => {
    frozen.current = null
    setChoice((c) => (c.mode === 'picked' ? { mode: 'auto', hit: null } : c))
  }, [])

  const line: PaperLine | null = pick ? hitLine(pick) : null
  const custom: CustomSource | null = !pick && usable ? { kind: 'topic', topic: typed, ...(scope ? { scope: scope.scope } : {}), areas } : null
  return { q, typed, usable, settled, hits, pick, line, custom, scope, scoping, areas, setQ, toggle, unpick, chooseChapter, toggleArea, freeze, resetPick }
}

export type TypeTopicState = ReturnType<typeof useTypeTopic>

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** The paper for a typed topic: its matched chapter as a line, or the topic of its own and the parts picked. */
export function typeView(t: TypeTopicState, className: string): PaperView {
  if (t.pick && t.line) {
    return {
      kind: 'Practice quiz',
      title: t.pick.chapterName,
      ghost: false,
      meta: t.pick.mine ? `${className} · from your ${t.pick.subject} book` : `${t.pick.from} · ${t.pick.subject}`,
      lines: [t.line],
      empty: '',
      ok: true,
    }
  }
  if (t.custom) {
    const s = t.scope?.scope ?? null
    const n = s?.focusAreas.length ?? 0
    return {
      kind: 'Practice quiz',
      title: s?.topic || cap(t.typed),
      ghost: false,
      meta: `${s?.subject ?? 'Any topic'} · written from what I know`,
      lines: [],
      empty: '',
      ok: true,
      body: (
        <div className="pb-src">
          <Sparkles aria-hidden="true" />
          <span className="pb-tl-t">
            <b>{t.areas.length ? t.areas.join(', ') : 'All of it'}</b>
            <span>{n > 1 ? (t.areas.length ? `${t.areas.length} of ${n} parts` : `Every part · ${n} parts`) : 'The whole topic'}</span>
          </span>
        </div>
      ),
    }
  }
  return { kind: 'Practice quiz', title: 'Your topic', ghost: true, meta: 'Type a topic on the left', lines: [], empty: 'Your topic lands here', ok: false }
}

/** The state word on a match, as the tiles show it (Solid needs none). */
function StateWord({ h }: { h: TopicHit }) {
  if (!h.label || h.label.tone === 'solid') return null
  return <span className={`pb-mst pb-mst-${h.label.tone}`}>{h.label.text}</span>
}

export default function TypeTopic({ t, books, lead, classShort, busy, onSubmit }: {
  t: TypeTopicState
  books: CatalogBook[]
  /** The book the syllabus opens on: its chapters fill the side when there are no gaps. */
  lead: CatalogBook | null
  /** "SS1", "Grade 10": whose books are searched. */
  classShort: string
  /** A quiz is being written: nothing here can change. */
  busy: boolean
  /** Enter in the box presses Create. */
  onSubmit: () => void
}) {
  const side = useMemo(() => sideChapters(books, lead), [books, lead])
  const narrowing = !t.pick && !!t.scope && t.scope.scope.focusAreas.length > 1
  const heading = !t.q.trim() ? 'Try one of these' : t.hits.length ? 'In your books' : narrowing ? 'Which part?' : 'Your topic'
  return (
    <div className="pb-typ">
      <div className="pb-ask">
        <label className="pb-lead" htmlFor="pb-tq">Quiz me on</label>
        <span className="pb-field">
          <input
            id="pb-tq"
            type="text"
            value={t.q}
            onChange={(e) => t.setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                onSubmit()
              }
            }}
            readOnly={busy}
            maxLength={TOPIC_MAX_LENGTH}
            autoComplete="off"
            enterKeyHint="go"
            placeholder="any topic, like enzymes"
          />
        </span>
      </div>
      <p className="pb-tcap"><Search aria-hidden="true" />I match what you type to your {classShort} books. Big topics? I{'’'}ll ask which part. <b>Any topic works.</b></p>
      <div className="pb-tcols">
        <div className="pb-tm">
          <p className="pb-col-h" id="pb-mh">{heading}</p>
          <div className="pb-mlist" role="group" aria-labelledby="pb-mh">
            {!t.q.trim() && (
              <div className="pb-ideas">
                {IDEAS.map((w) => <button key={w} type="button" className="pb-chip" disabled={busy} onClick={() => t.setQ(w)}>{w}</button>)}
              </div>
            )}
            {t.hits.map((h) => (
              <button
                key={h.key}
                type="button"
                className={`pb-mrow pb-f-${familyFor(h.subject).name}`}
                aria-pressed={t.pick?.key === h.key}
                disabled={busy}
                onClick={() => t.toggle(h)}
              >
                <PbTile art={h.art} family={familyFor(h.subject).name} tone="none" size={40} flat />
                <span className="pb-mt"><b>{h.chapterName}</b><span>{hitWhere(h, books)}</span></span>
                <StateWord h={h} />
                <span className="pb-pick" aria-hidden="true"><Check /></span>
              </button>
            ))}
            {t.usable && !t.pick && t.settled && !t.hits.length && (
              <div className="pb-none pb-none-t">
                <b>Not in your books, and that{'’'}s fine.</b>
                <span>Any topic works. I{'’'}ll write it from what I know, and the paper says so.</span>
              </div>
            )}
            {t.usable && !t.pick && t.scoping && <p className="pb-scoping" role="status">Finding its parts{'…'}</p>}
            {narrowing && t.scope && (
              <div className="pb-narrow">
                {t.hits.length > 0 && <p className="pb-col-h">Which part?</p>}
                <div className="pb-areas" role="group" aria-label={`Parts of ${t.scope.scope.topic}`}>
                  <button type="button" className="pb-chip" aria-pressed={t.areas.length === 0} disabled={busy} onClick={() => t.toggleArea(null)}>All of it</button>
                  {t.scope.scope.focusAreas.map((a) => (
                    <button key={a} type="button" className="pb-chip" aria-pressed={t.areas.includes(a)} disabled={busy} onClick={() => t.toggleArea(a)}>{a}</button>
                  ))}
                </div>
              </div>
            )}
            {t.scope && !t.scope.scope.teachable && (
              <p className="pb-tnote"><AlertCircle aria-hidden="true" />I couldn{'’'}t break this one into parts. The quiz will cover it broadly.</p>
            )}
          </div>
        </div>
        {side.list.length > 0 && (
          <div className="pb-tside">
            <p className="pb-col-h" id="pb-sideh">{side.gaps ? 'Your gaps' : 'Your chapters'}</p>
            <div className="pb-glist" role="group" aria-labelledby="pb-sideh">
              {side.list.map(({ book, chapter }) => (
                <button key={`${book.id}-${chapter.id}`} type="button" className="pb-grow" disabled={busy} onClick={() => t.chooseChapter(book, chapter)}>
                  <PbTile art={chapter.art} family={familyFor(book.subject).name} tone="none" size={28} flat />
                  <span className="pb-mt"><b>{chapter.name}</b><span>{book.subject}</span></span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
