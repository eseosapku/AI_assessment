'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type DragEvent } from 'react'
import { ArrowRight, ClipboardPaste, FileText, Loader2, X } from 'lucide-react'
import type { WeakArea } from '@/lib/studylab/persona'
import { setHomeworkImage, setHomeworkText } from '@/lib/studylab/homeworkHandoff'
import { downscaleDataUrl } from '@/lib/studylab/imageScale'
import { pdfFirstPageToDataUrl } from '@/lib/studylab/pdfToImage'
import { subjectStyle } from '@/lib/studylab/subjectFamily'
import { unshout } from '@/lib/studylab/hubLessons'
import { cannotRead, notesFileKind } from '@/lib/studylab/documents/read'
import { useNotesUpload } from '@/components/studylab/notes/useNotesUpload'
import { gapLessonBody, glyphFor, homeworkTitle, isQuestionPaste } from './hubModel'
import { HubBring, WhichIsIt, type BringKind } from './HubBring'
import { GlazedTile } from './HubTile'
import { createLesson, LessonNeedsPlanError } from '@/lib/studylab/startLesson'
import { useAuth } from '@/components/AuthProvider'
import { readyLessonsFor, type ReadyLessonEntry } from '@/lib/ready'
import { useSubscription } from '@/components/SubscriptionProvider'
import s from './hub.module.css'

/** Something handed to the box from the page: a topic to fill, or a gap to aim at. */
export type HubFill = { topic: string; subject?: string; gap?: WeakArea; at: number }

/** What the box holds besides words. Homework, in the end: a photo, a file, or a pasted question. */
type Attachment = { kind: 'photo' | 'file' | 'paste'; name: string; image?: string; text?: string }

type Stage = 'idle' | 'attaching' | 'reading' | 'building'

/** Something dropped or pasted that could be either: the student is asked which. */
type Unsaid = { files: File[] } | { text: string }

/** Pages of a set sheet after the first, which is read as a picture. */
const SHEET_PAGES = 5

/** The words of a homework file that has any: a Word sheet, a deck, a PDF past its first page. */
async function homeworkWords(file: File): Promise<string> {
  const kind = notesFileKind(file)
  if (kind === 'text') return (await file.text()).trim()
  if (kind === 'word' || kind === 'slides') {
    const { readSlides, readWord } = await import('@/lib/studylab/documents/office')
    const bytes = new Uint8Array(await file.arrayBuffer())
    return (kind === 'word' ? await readWord(bytes) : await readSlides(bytes)).map((p) => p.text).join('\n\n')
  }
  if (kind !== 'pdf') return ''
  const { openPdf, pdfPageText } = await import('@/lib/studylab/documents/pdf')
  const pdf = await openPdf(await file.arrayBuffer())
  try {
    const rest: string[] = []
    for (let n = 2; n <= Math.min(pdf.numPages, SHEET_PAGES); n++) {
      const text = await pdfPageText(pdf, n)
      if (text) rest.push(`Page ${n} of the sheet:\n${text}`)
    }
    return rest.join('\n\n')
  } finally {
    void pdf.destroy()
  }
}

function readDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = reject
    r.readAsDataURL(file)
  })
}

const PHONE = '(max-width: 640px)'
function usePhone(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(PHONE)
      mq.addEventListener('change', cb)
      return () => mq.removeEventListener('change', cb)
    },
    () => window.matchMedia(PHONE).matches,
    () => false,
  )
}

/**
 * "Teach me about ___": one box that starts every kind of lesson. Typed words
 * build a lesson on that; a gap picked from the list below builds one aimed at
 * it. Under it, the two things a student brings: notes to be taught from, which
 * go to their own outline page, and homework, which goes in the box.
 */
export function HubAsk({
  userId,
  seedSubject,
  fill,
  onCreated,
}: {
  userId: string
  /** Arriving from "Study this" on a weak subject: the lesson is pitched at that subject. */
  seedSubject: string
  /** A topic or a gap handed in from the lists. `at` lets the same one be sent twice. */
  fill: HubFill | null
  onCreated: (id: string) => void
}) {
  const [title, setTitle] = useState('')
  const [subject, setSubject] = useState('')
  const [gap, setGap] = useState<WeakArea | null>(null)
  const [attachment, setAttachment] = useState<Attachment | null>(null)
  const [stage, setStage] = useState<Stage>('idle')
  const [error, setError] = useState<string | null>(null)
  const [hint, setHint] = useState<string | null>(null)
  const [dropping, setDropping] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const startBtn = useRef<HTMLButtonElement>(null)
  const phone = usePhone()
  const [unsaid, setUnsaid] = useState<Unsaid | null>(null)
  // The last Paste button pressed, so Ctrl+V after it is not asked about again.
  const pasteAs = useRef<BringKind | null>(null)
  const { snapshot, ready: planReady, openPaywall, refresh: refreshPlan } = useSubscription()
  const unpaid = planReady && !snapshot.isSubscribed
  const { user } = useAuth()
  const readyLessons = unpaid && snapshot.readyLevel ? readyLessonsFor(snapshot.readyLevel, user?.subjects ?? []) : []
  const [opening, setOpening] = useState<string | null>(null)
  const notes = useNotesUpload(userId, useCallback(() => openPaywall('study'), [openPaywall]))

  useEffect(() => {
    if (!seedSubject) return
    setSubject(seedSubject)
    input.current?.focus()
  }, [seedSubject])

  useEffect(() => {
    if (!fill) return
    setError(null)
    setHint(null)
    setTitle(fill.gap ? fill.gap.label : fill.topic)
    if (fill.gap) {
      setGap(fill.gap)
      setAttachment(null)
      startBtn.current?.focus({ preventScroll: true })
    } else {
      setGap(null)
      if (fill.subject) setSubject(fill.subject)
      input.current?.focus({ preventScroll: true })
    }
  }, [fill])

  const busy = stage !== 'idle' || !!notes.stage
  const ready = !!attachment || title.trim().length > 0

  const attachFile = async (file: File, kind: Attachment['kind']) => {
    setError(null)
    setHint(null)
    const type = notesFileKind(file)
    const why = cannotRead(file)
    if (!type || why) {
      setError(why ?? 'That kind of file can’t be read. Try a photo, a PDF or a Word file.')
      return
    }
    setStage('attaching')
    try {
      if (type !== 'image' && type !== 'pdf') {
        const text = await homeworkWords(file)
        if (!text) throw new Error('empty')
        setAttachment({ kind: 'file', name: file.name, text })
      } else {
        const raw = type === 'pdf' ? await pdfFirstPageToDataUrl(file) : await readDataUrl(file)
        const image = await downscaleDataUrl(raw)
        const name = kind === 'photo' ? 'Photo of your page' : kind === 'paste' ? 'Pasted picture' : file.name
        // Only the first page is read as a picture; the words of the rest go with it.
        const text = type === 'pdf' ? await homeworkWords(file).catch(() => '') : ''
        setAttachment({ kind, name, image, ...(text ? { text } : {}) })
      }
      setGap(null)
      setTitle((t) => (gap && t === gap.label ? '' : t))
      input.current?.focus({ preventScroll: true })
    } catch {
      setError('Couldn’t read that file. Try another, or a photo of the page.')
    } finally {
      setStage('idle')
    }
  }

  const attachText = (text: string) => {
    setError(null)
    setHint(null)
    setGap(null)
    setTitle((t) => (gap && t === gap.label ? '' : t))
    setAttachment({ kind: 'paste', name: 'Pasted question', text: text.trim() })
    input.current?.focus({ preventScroll: true })
  }

  const bring = (what: Unsaid, kind: BringKind) => {
    setUnsaid(null)
    pasteAs.current = null
    setError(null)
    setHint(null)
    notes.setError(null)
    if ('text' in what) {
      if (kind === 'notes') void notes.addText(what.text)
      else attachText(what.text)
    } else if (kind === 'notes') void notes.addFiles(what.files)
    else void attachFile(what.files[0], what.files[0].name === 'pasted' ? 'paste' : 'file')
  }
  /** Asked unless a Paste button already said. */
  const offer = (what: Unsaid) => {
    if (pasteAs.current) bring(what, pasteAs.current)
    else {
      setError(null)
      setHint(null)
      setUnsaid(what)
    }
  }

  // A picture pasted anywhere on the page, or a stretch of text pasted into the
  // box, is notes or homework: asked which. Ordinary words pasted into a field
  // stay ordinary.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (busy) return
      const file = Array.from(e.clipboardData?.items ?? []).find((i) => i.kind === 'file' && notesFileKind({ type: i.type, name: '' }))?.getAsFile()
      if (file) {
        e.preventDefault()
        offer({ files: [file.type.startsWith('image/') ? new File([file], 'pasted', { type: file.type }) : file] })
        return
      }
      if (e.target === input.current) {
        const text = e.clipboardData?.getData('text/plain') ?? ''
        if (isQuestionPaste(text)) {
          e.preventDefault()
          offer({ text })
        }
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }) // re-bound each render so it sees the current box

  // A file dropped anywhere but the box would make the browser open it and leave the page.
  useEffect(() => {
    const block = (e: globalThis.DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault()
    }
    window.addEventListener('dragover', block)
    window.addEventListener('drop', block)
    return () => {
      window.removeEventListener('dragover', block)
      window.removeEventListener('drop', block)
    }
  }, [])

  const pasteButton = async (kind: BringKind) => {
    if (busy) return
    setError(null)
    setHint(null)
    notes.setError(null)
    pasteAs.current = kind
    const keys = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘V' : 'Ctrl+V'
    try {
      if (navigator.clipboard?.read) {
        const items = await navigator.clipboard.read()
        for (const item of items) {
          const type = item.types.find((t) => t.startsWith('image/'))
          if (type) {
            const blob = await item.getType(type)
            bring({ files: [new File([blob], 'pasted', { type })] }, kind)
            return
          }
        }
        const textItem = items.find((i) => i.types.includes('text/plain'))
        const text = textItem ? await (await textItem.getType('text/plain')).text() : ''
        if (text.trim()) {
          bring({ text }, kind)
          return
        }
        setHint(kind === 'notes' ? 'Nothing to paste yet. Copy your notes first.' : 'Nothing to paste yet. Copy the question first.')
        return
      }
      throw new Error('no clipboard')
    } catch {
      setHint(`Press ${keys} to paste it here.`)
      input.current?.focus()
    }
  }

  const onDrop = (e: DragEvent<HTMLFormElement>) => {
    e.preventDefault()
    setDropping(false)
    const files = [...e.dataTransfer.files]
    pasteAs.current = null
    if (files.length && !busy) offer({ files })
  }

  const reset = () => {
    setTitle('')
    setSubject('')
    setGap(null)
    setAttachment(null)
  }

  const startHomework = async (att: Attachment) => {
    const note = title.trim()
    const text = [att.text, note].filter(Boolean).join('\n\n')
    let name = att.image ? 'Homework problem' : homeworkTitle(text)
    let homeworkSubject = ''
    if (att.image) {
      // Read the page to name the lesson. Only the plan check stops here; if
      // reading fails, the lesson is still built, under a plain name.
      setStage('reading')
      const res = await fetch('/api/studylab/snap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: userId, image: att.image }),
      }).catch(() => null)
      const json = res ? await res.json().catch(() => null) : null
      if (res?.status === 402) throw new LessonNeedsPlanError()
      if (res?.ok && json) {
        name = json.title || name
        homeworkSubject = json.subject || ''
      }
    }
    setStage('building')
    const id = await createLesson({ user_id: userId, title: name, subject: homeworkSubject, origin: 'homework' }, 'Couldn’t build that lesson. Try again.')
    if (att.image) setHomeworkImage(id, att.image)
    if (text) setHomeworkText(id, text)
    return id
  }

  const start = async () => {
    if (busy) return
    if (!ready) {
      input.current?.focus()
      return
    }
    setError(null)
    setHint(null)
    setStage('building')
    try {
      let id: string
      if (attachment) id = await startHomework(attachment)
      else if (gap && title.trim() === gap.label) id = await createLesson(gapLessonBody(gap, userId), 'Couldn’t start that lesson. Check your connection and try again.')
      else id = await createLesson({ user_id: userId, title: title.trim(), subject: subject.trim(), origin: 'scratch' }, 'Couldn’t build that lesson. Try again.')
      reset()
      onCreated(id)
      void refreshPlan()
    } catch (err) {
      if (err instanceof LessonNeedsPlanError) {
        void refreshPlan()
        openPaywall('study', { topic: title.trim() || undefined })
        return
      }
      setError(err instanceof Error && err.message ? err.message : 'Something went wrong. Try again.')
    } finally {
      setStage('idle')
    }
  }

  const startReady = async (lesson: ReadyLessonEntry) => {
    if (busy || opening) return
    setError(null)
    setHint(null)
    setOpening(lesson.id)
    try {
      onCreated(await createLesson({ user_id: userId, ready: lesson.id }))
    } catch (err) {
      if (err instanceof LessonNeedsPlanError) openPaywall('study')
      else setError(err instanceof Error && err.message ? err.message : 'Something went wrong. Try again.')
    } finally {
      setOpening(null)
      void refreshPlan()
    }
  }

  const chip = attachment ? (
    <span className={s.chip}>
      {attachment.image
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={attachment.image} alt="" className={s.chipThumb} />
        : attachment.kind === 'file' ? <FileText aria-hidden /> : <ClipboardPaste aria-hidden />}
      <span className={s.chipName}>{attachment.name}</span>
      <button type="button" className={s.chipX} onClick={() => { setAttachment(null); input.current?.focus() }} disabled={busy} aria-label={`Remove ${attachment.name}`}>
        <X aria-hidden />
      </button>
    </span>
  ) : gap ? (
    <span className={`${s.chip} ss-lesson`} style={subjectStyle(gap.subjectName)}>
      <GlazedTile glyph={glyphFor(gap.subjectName)} size={20} state={gap.status === 'gap' ? 'gap' : 'shaky'} />
      <span className={s.chipName} title={unshout(gap.subjectName)}>{gap.status === 'gap' ? 'Gap' : 'Shaky'}</span>
      <button type="button" className={s.chipX} onClick={() => { setGap(null); input.current?.focus() }} disabled={busy} aria-label="Not aimed at this gap">
        <X aria-hidden />
      </button>
    </span>
  ) : subject ? (
    <span className={s.chip}>
      <span className={s.chipName}>{unshout(subject)}</span>
      <button type="button" className={s.chipX} onClick={() => { setSubject(''); input.current?.focus() }} disabled={busy} aria-label={`Not just ${subject}`}>
        <X aria-hidden />
      </button>
    </span>
  ) : null

  const said = error || notes.error || hint
  const label = stage === 'reading' ? 'Reading' : stage === 'building' ? 'Building' : stage === 'attaching' ? 'Opening' : 'Start'

  return (
    <>
      <form
        data-tour="learnspace-new"
        className={s.ask}
        data-drop={dropping}
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void start()
        }}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return
          e.preventDefault()
          setDropping(true)
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false)
        }}
        onDrop={onDrop}
      >
        <label className={s.lead} htmlFor="hub-topic">Teach me about</label>
        <span className={s.field}>
          {chip}
          <input
            ref={input}
            id="hub-topic"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value)
              if (gap && e.target.value.trim() !== gap.label) setGap(null)
            }}
            autoComplete="off"
            enterKeyHint="go"
            placeholder={attachment ? 'add a note' : phone ? 'what confused you' : 'something that confused you'}
            aria-describedby={said ? 'hub-ask-say' : undefined}
          />
        </span>
        <button
          ref={startBtn}
          type="submit"
          className={s.start}
          aria-disabled={stage === 'idle' && (!ready || !!notes.stage)}
          data-busy={stage !== 'idle'}
        >
          {stage !== 'idle' && <Loader2 className="animate-spin" aria-hidden />}
          <span>{label}</span>
          {stage === 'idle' && <ArrowRight aria-hidden />}
        </button>
      </form>

      {said && (
        <p id="hub-ask-say" role={error || notes.error ? 'alert' : 'status'} className={s.say} data-tone={error || notes.error ? 'bad' : undefined}>
          {said}
        </p>
      )}

      {readyLessons.length > 0 && (
        <section className={s.ready} aria-labelledby="hub-ready">
          <h2 id="hub-ready">Your first lesson is free. Pick one.</h2>
          <ul>
            {readyLessons.map((l) => (
              <li key={l.id}>
                <button type="button" className="ss-lesson" style={subjectStyle(l.subject)} onClick={() => void startReady(l)} disabled={!!opening} aria-busy={opening === l.id}>
                  <GlazedTile glyph={glyphFor(l.subject)} size={34} state="solid" />
                  <span><b>{l.title}</b><small>{l.subject}</small></span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {unpaid && !said && !readyLessons.length && (
        <p className={s.free}>
          {snapshot.freeLesson === 'available' ? (
            'Your first full lesson is free.'
          ) : snapshot.freeLessonId && !snapshot.freeLessonDone ? (
            <>
              Your free lesson is still open.{' '}
              <button type="button" className={s.lnk} onClick={() => onCreated(snapshot.freeLessonId!)}>Carry on with it</button>
            </>
          ) : (
            <>
              You’ve had your free lesson.{' '}
              <button type="button" className={s.lnk} onClick={() => openPaywall('study')}>See what comes next</button>
            </>
          )}
        </p>
      )}

      {unsaid ? (
        <WhichIsIt
          name={'text' in unsaid ? 'what you pasted' : unsaid.files.length > 1 ? `these ${unsaid.files.length} files` : unsaid.files[0].name === 'pasted' ? 'that picture' : unsaid.files[0].name}
          onPick={(kind) => bring(unsaid, kind)}
          onDrop={() => setUnsaid(null)}
        />
      ) : (
        <HubBring
          busy={busy}
          notesStage={notes.stage}
          onNotesFiles={(files) => bring({ files }, 'notes')}
          onHomeworkFile={(file, photo) => {
            setUnsaid(null)
            notes.setError(null)
            void attachFile(file, photo ? 'photo' : 'file')
          }}
          onPaste={(kind) => void pasteButton(kind)}
          onCancelNotes={notes.cancel}
        />
      )}
    </>
  )
}
