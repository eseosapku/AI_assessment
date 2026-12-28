'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Check, ChevronDown, Loader2, Pencil, Trash2 } from 'lucide-react'
import { useAuth } from '@/components/AuthProvider'
import { useSubscription } from '@/components/SubscriptionProvider'
import { Modal } from '@/components/ui/Modal'
import { CURRENT_ASSESSMENT_KEY } from '@/lib/assessment-retake'
import { PaymentRequiredError, runGeneration } from '@/lib/practice/generate'
import { rangeWords } from '@/lib/studylab/documents/outline'
import { nextPart, partPlace, type PartLesson } from '@/lib/studylab/documents/progress'
import { fetchPart, partQuizPayload } from '@/lib/studylab/documents/quiz'
import type { DocSection, DocumentSummary } from '@/lib/studylab/documents/types'
import { openLearnSpace } from '@/lib/studylab/openSpace'
import { createLesson, LessonNeedsPlanError } from '@/lib/studylab/startLesson'
import { subjectStyle } from '@/lib/studylab/subjectFamily'
import s from './notes.module.css'

type Notes = DocumentSummary & { lessons: PartLesson[] }

/**
 * One file of the student's own, as its parts: what each is about, where it is
 * in the file, and how far they have got. A part is one lesson.
 */
export default function NotesPage({ id }: { id: string }) {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const router = useRouter()
  const { openPaywall } = useSubscription()
  const [notes, setNotes] = useState<Notes | null>(null)
  const [failed, setFailed] = useState<'gone' | 'net' | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState<{ part: string; what: 'lesson' | 'quiz' } | null>(null)
  const [error, setError] = useState<{ part: string; say: string } | null>(null)
  const [naming, setNaming] = useState(false)
  const [removing, setRemoving] = useState(false)
  const quiz = useRef<AbortController | null>(null)
  useEffect(() => () => quiz.current?.abort(), [])

  const load = useCallback(async (quiet = false) => {
    if (!userId) return
    try {
      const res = await fetch(`/api/studylab/documents/${encodeURIComponent(id)}?user_id=${encodeURIComponent(userId)}`)
      const json = await res.json().catch(() => null)
      if (res.status === 404) return setFailed('gone')
      if (!res.ok || !json?.data) throw new Error('load failed')
      setNotes(json.data)
      setFailed(null)
      if (!quiet) setOpen(nextPart(json.data.sections, json.data.lessons))
    } catch {
      if (!quiet) setFailed('net')
    }
  }, [id, userId])
  useEffect(() => void load(), [load])

  // A lesson opens in its own tab, so coming back here is coming back from it.
  useEffect(() => {
    const back = () => document.visibilityState === 'visible' && void load(true)
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [load])

  const next = useMemo(() => (notes ? nextPart(notes.sections, notes.lessons) : null), [notes])
  const done = useMemo(() => (notes ? notes.sections.filter((p) => partPlace(p.id, notes.lessons).place.kind === 'completed').length : 0), [notes])

  const learn = async (part: DocSection) => {
    if (busy || !notes || !userId) return
    const { lessonId } = partPlace(part.id, notes.lessons)
    if (lessonId) return openLearnSpace(lessonId, router)
    setBusy({ part: part.id, what: 'lesson' })
    setError(null)
    try {
      const made = await createLesson({ user_id: userId, origin: 'document', document_id: notes.id, document_section: part.id, title: part.title, subject: notes.subject })
      openLearnSpace(made, router)
      void load(true)
    } catch (e) {
      if (e instanceof LessonNeedsPlanError) openPaywall('study')
      else setError({ part: part.id, say: (e as Error).message })
    }
    setBusy(null)
  }

  const quizMe = async (part: DocSection) => {
    if (busy || !notes || !userId) return
    const ctrl = new AbortController()
    quiz.current = ctrl
    setBusy({ part: part.id, what: 'quiz' })
    setError(null)
    try {
      const text = await fetchPart(notes.id, part.id, userId)
      const made = await runGeneration(partQuizPayload(text, { userId, className: user?.class, points: part.points }), { signal: ctrl.signal })
      if (ctrl.signal.aborted) return
      sessionStorage.setItem(CURRENT_ASSESSMENT_KEY, JSON.stringify(made))
      router.push('/assessment')
      return
    } catch (e) {
      if (ctrl.signal.aborted) return
      if (e instanceof PaymentRequiredError) openPaywall('assessment')
      else setError({ part: part.id, say: 'The quiz didn’t come through. Try again in a moment.' })
    }
    setBusy(null)
  }

  if (failed) {
    return (
      <div className={s.page}>
        <Back />
        <div className={s.lost} role="alert">
          <h1>{failed === 'gone' ? 'These notes aren’t here any more' : 'Your notes didn’t load'}</h1>
          <p>{failed === 'gone' ? 'They may have been removed. You can add the file again from LearnSpace.' : 'They’re safe. Check your connection.'}</p>
          {failed === 'net' && <button type="button" className={s.quiet} onClick={() => { setFailed(null); void load() }}>Try again</button>}
        </div>
      </div>
    )
  }
  if (!notes) {
    return (
      <div className={s.page} aria-busy="true">
        <Back />
        <div className={s.skHead} />
        <div className={s.skList} />
        <span className="sr-only" role="status">Loading your notes</span>
      </div>
    )
  }

  const { sections, word } = notes
  const unit = `${word}${notes.pageCount === 1 ? '' : 's'}`
  const some = notes.pagesRead < notes.pageCount && notes.kind === 'pdf'
  return (
    <div className={`${s.page} ss-lesson`} style={subjectStyle(notes.subject ?? notes.title)}>
      <Back />
      <header className={s.head}>
        {naming ? (
          <Rename
            title={notes.title}
            onCancel={() => setNaming(false)}
            onSave={async (title) => {
              const res = await fetch(`/api/studylab/documents/${notes.id}`, {
                method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: userId, title }),
              })
              const json = await res.json().catch(() => null)
              if (!res.ok) throw new Error(json?.error || 'Couldn’t rename it. Try again.')
              setNotes({ ...notes, title: json?.data?.title ?? title })
              setNaming(false)
            }}
          />
        ) : (
          <h1>{notes.title}</h1>
        )}
        <p className={s.facts}>
          {notes.subject && <span>{notes.subject}</span>}
          <span>{word === 'part' ? `${sections.length} ${sections.length === 1 ? 'part' : 'parts'}` : `${notes.pageCount} ${unit}, ${sections.length} ${sections.length === 1 ? 'part' : 'parts'}`}</span>
          {!naming && (
            <span className={s.tools}>
              <button type="button" onClick={() => setNaming(true)}><Pencil aria-hidden />Rename</button>
              <button type="button" onClick={() => setRemoving(true)}><Trash2 aria-hidden />Remove</button>
            </span>
          )}
        </p>
        {some && <p className={s.note}>{notes.pageCount - notes.pagesRead} {word}s had no words Kana could read, so they’re left out.</p>}
        <div className={s.track}>
          <span role="img" aria-label={`${done} of ${sections.length} parts finished`}>
            {sections.map((p) => <i key={p.id} data-place={partPlace(p.id, notes.lessons).place.kind} />)}
          </span>
          <b>{done === 0 ? 'Not started' : done === sections.length ? 'All finished' : `${done} of ${sections.length} finished`}</b>
        </div>
      </header>

      <ol className={s.parts} aria-label="Parts">
        {sections.map((part) => {
          const { place, lessonId } = partPlace(part.id, notes.lessons)
          const isOpen = open === part.id
          const mine = busy?.part === part.id ? busy.what : null
          return (
            <li key={part.id} className={s.part} data-open={isOpen} data-place={place.kind}>
              <h2>
                <button type="button" aria-expanded={isOpen} aria-controls={`part-${part.id}`} onClick={() => setOpen(isOpen ? null : part.id)}>
                  <span className={s.mark} aria-hidden>{place.kind === 'completed' && <Check />}</span>
                  <span className={s.words}>
                    <b>{part.title}</b>
                    {part.about && <span>{part.about}</span>}
                  </span>
                  <span className={s.where}>
                    {rangeWords(part, word)}
                    {place.kind === 'completed' ? <em data-tone="good">Finished</em> : place.kind === 'underway' ? <em>{place.total ? `Step ${place.at} of ${place.total}` : 'Started'}</em> : part.id === next && done > 0 ? <em>Next</em> : null}
                  </span>
                  <ChevronDown className={s.chev} aria-hidden />
                </button>
              </h2>
              {isOpen && (
                <div id={`part-${part.id}`} className={s.body}>
                  {part.points.length > 0 && <ul>{part.points.map((p) => <li key={p}>{p}</li>)}</ul>}
                  <div className={s.acts}>
                    <button type="button" className={s.go} onClick={() => void learn(part)} aria-disabled={!!busy}>
                      {mine === 'lesson' && <Loader2 className="animate-spin" aria-hidden />}
                      {mine === 'lesson' ? 'Opening' : place.kind === 'underway' ? 'Carry on' : place.kind === 'completed' ? 'Open the lesson' : lessonId ? 'Open the lesson' : 'Learn this'}
                    </button>
                    <button type="button" className={s.quiet} onClick={() => void quizMe(part)} aria-disabled={!!busy}>
                      {mine === 'quiz' && <Loader2 className="animate-spin" aria-hidden />}
                      {mine === 'quiz' ? 'Writing your quiz' : 'Quiz me on it'}
                    </button>
                  </div>
                  {error?.part === part.id && <p className={s.err} role="alert">{error.say}</p>}
                </div>
              )}
            </li>
          )
        })}
      </ol>

      {removing && (
        <Remove
          title={notes.title}
          lessons={notes.lessons.length}
          onClose={() => setRemoving(false)}
          onRemove={async () => {
            const res = await fetch(`/api/studylab/documents/${notes.id}?user_id=${encodeURIComponent(userId ?? '')}`, { method: 'DELETE' })
            if (!res.ok && res.status !== 404) throw new Error('Couldn’t remove it. Try again.')
            router.replace('/studylab')
          }}
        />
      )}
    </div>
  )
}

function Back() {
  return <Link href="/studylab" className={s.back}><ArrowLeft aria-hidden />LearnSpace</Link>
}

function Rename({ title, onSave, onCancel }: { title: string; onSave: (title: string) => Promise<void>; onCancel: () => void }) {
  const [text, setText] = useState(title)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (saving || !text.trim()) return
    setSaving(true)
    setError(null)
    try {
      await onSave(text.trim())
    } catch (err) {
      setError((err as Error).message)
      setSaving(false)
    }
  }
  return (
    <form className={s.rename} onSubmit={save} onKeyDown={(e) => e.key === 'Escape' && onCancel()}>
      <input autoFocus value={text} maxLength={120} onChange={(e) => setText(e.target.value)} aria-label="Name of these notes" />
      <button type="submit" className={s.quiet} disabled={saving || !text.trim()}>Save</button>
      <button type="button" className={s.plain} onClick={onCancel}>Cancel</button>
      {error && <p className={s.err} role="alert">{error}</p>}
    </form>
  )
}

function Remove({ title, lessons, onClose, onRemove }: { title: string; lessons: number; onClose: () => void; onRemove: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <Modal open onClose={onClose} labelledBy="notes-remove-h" className="max-w-[460px]">
     <div className={s.dialog}>
      <h2 id="notes-remove-h">Remove these notes?</h2>
      <p>
        “{title}” and its outline go for good.{' '}
        {lessons > 0 ? `The ${lessons === 1 ? 'lesson' : `${lessons} lessons`} you started from it stay in your History.` : 'You can add the file again any time.'}
      </p>
      {error && <p className={s.err} role="alert">{error}</p>}
      <div>
        <button type="button" className={s.quiet} onClick={onClose}>Keep them</button>
        <button
          type="button"
          className={s.bad}
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            setError(null)
            try {
              await onRemove()
            } catch (e) {
              setError((e as Error).message)
              setBusy(false)
            }
          }}
        >
          Remove
        </button>
      </div>
     </div>
    </Modal>
  )
}
