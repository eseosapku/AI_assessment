'use client'

import { useEffect, useRef, useState, useSyncExternalStore, type DragEvent } from 'react'
import { ArrowRight, Camera, ClipboardPaste, FileText, Loader2, Upload, X } from 'lucide-react'
import type { WeakArea } from '@/lib/studylab/persona'
import { setHomeworkImage, setHomeworkText } from '@/lib/studylab/homeworkHandoff'
import { downscaleDataUrl } from '@/lib/studylab/imageScale'
import { pdfFirstPageToDataUrl } from '@/lib/studylab/pdfToImage'
import { subjectStyle } from '@/lib/studylab/subjectFamily'
import { unshout } from '@/lib/studylab/hubLessons'
import { fileKind, gapLessonBody, glyphFor, homeworkTitle, isQuestionPaste } from './hubModel'
import { GlazedTile } from './HubTile'
import { createLesson, LessonNeedsPlanError } from '@/lib/studylab/startLesson'
import { useSubscription } from '@/components/SubscriptionProvider'
import s from './hub.module.css'

/** Something handed to the box from the page: a topic to fill, or a gap to aim at. */
export type HubFill = { topic: string; subject?: string; gap?: WeakArea; at: number }

/** What the box holds besides words. Homework, in the end: a photo, a file, or a pasted question. */
type Attachment = { kind: 'photo' | 'file' | 'paste'; name: string; image?: string; text?: string }

type Stage = 'idle' | 'attaching' | 'reading' | 'building'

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
 * it; a photo, a file or a pasted question builds a homework lesson.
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
  const { snapshot, ready: planReady, openPaywall, refresh: refreshPlan } = useSubscription()
  const unpaid = planReady && !snapshot.isSubscribed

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

  const busy = stage !== 'idle'
  const ready = !!attachment || title.trim().length > 0

  const attachFile = async (file: File, kind: Attachment['kind']) => {
    setError(null)
    setHint(null)
    const type = fileKind(file)
    if (!type) {
      setError('That kind of file can’t be read. Try a photo, a PDF or a text file.')
      return
    }
    setStage('attaching')
    try {
      if (type === 'text') {
        const text = (await file.text()).trim()
        if (!text) throw new Error('empty')
        setAttachment({ kind: 'file', name: file.name, text })
      } else {
        const raw = type === 'pdf' ? await pdfFirstPageToDataUrl(file) : await readDataUrl(file)
        const image = await downscaleDataUrl(raw)
        const name = kind === 'photo' ? 'Photo of your page' : kind === 'paste' ? 'Pasted picture' : file.name
        setAttachment({ kind, name, image })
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

  // A picture pasted anywhere on the page, or a whole question pasted into the
  // box, is homework. Ordinary words pasted into a field stay ordinary.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (busy) return
      const file = Array.from(e.clipboardData?.items ?? []).find((i) => i.kind === 'file' && fileKind({ type: i.type, name: '' }))?.getAsFile()
      if (file) {
        e.preventDefault()
        void attachFile(file, file.type.startsWith('image/') ? 'paste' : 'file')
        return
      }
      if (e.target === input.current) {
        const text = e.clipboardData?.getData('text/plain') ?? ''
        if (isQuestionPaste(text)) {
          e.preventDefault()
          attachText(text)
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

  const pasteButton = async () => {
    if (busy) return
    setError(null)
    setHint(null)
    const keys = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘V' : 'Ctrl+V'
    try {
      if (navigator.clipboard?.read) {
        const items = await navigator.clipboard.read()
        for (const item of items) {
          const type = item.types.find((t) => t.startsWith('image/'))
          if (type) {
            const blob = await item.getType(type)
            await attachFile(new File([blob], 'pasted', { type }), 'paste')
            return
          }
        }
        const textItem = items.find((i) => i.types.includes('text/plain'))
        const text = textItem ? await (await textItem.getType('text/plain')).text() : ''
        if (text.trim()) {
          if (isQuestionPaste(text)) attachText(text)
          else {
            setTitle(text.trim())
            setGap(null)
            input.current?.focus()
          }
          return
        }
        setHint('Nothing to paste yet. Copy the question first.')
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
    const file = e.dataTransfer.files?.[0]
    if (file && !busy) void attachFile(file, 'file')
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
            aria-describedby={error || hint ? 'hub-ask-say' : undefined}
          />
        </span>
        <button
          ref={startBtn}
          type="submit"
          className={s.start}
          aria-disabled={!busy && !ready}
          data-busy={busy}
        >
          {busy && <Loader2 className="animate-spin" aria-hidden />}
          <span>{label}</span>
          {!busy && <ArrowRight aria-hidden />}
        </button>
      </form>

      {(error || hint) && (
        <p id="hub-ask-say" role={error ? 'alert' : 'status'} className={s.say} data-tone={error ? 'bad' : undefined}>
          {error || hint}
        </p>
      )}

      {unpaid && !error && !hint && (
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

      <div className={s.hwk} role="group" aria-labelledby="hub-hwk" data-tour="learnspace-homework">
        <span id="hub-hwk" className={s.hq}>Got an assignment?</span>
        <label className={s.up} aria-disabled={busy}>
          <Camera aria-hidden />
          <span className={s.long}>Take a photo</span>
          <span className={s.short}>Photo</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void attachFile(f, 'photo')
            }}
          />
        </label>
        <label className={s.up} aria-disabled={busy}>
          <Upload aria-hidden />
          <span className={s.long}>Upload a file</span>
          <span className={s.short}>File</span>
          <input
            type="file"
            accept="image/*,application/pdf,.pdf,text/plain,.txt"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void attachFile(f, 'file')
            }}
          />
        </label>
        <button type="button" className={s.up} onClick={() => void pasteButton()} aria-disabled={busy}>
          <ClipboardPaste aria-hidden />
          <span className={s.long}>Paste it</span>
          <span className={s.short}>Paste</span>
        </button>
        <span className={s.or}>or drop it on the box</span>
      </div>
    </>
  )
}
