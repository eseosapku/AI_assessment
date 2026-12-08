'use client'

import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react'
import { Check, Loader2, X } from 'lucide-react'
import { NOTES_MAX_LENGTH, NOTES_MIN_LENGTH, TOPIC_MAX_LENGTH, isUsableNotes, normalizeNotes, normalizeTopic, sanitizeScope, type QuizScope } from '@/lib/quiz-topic'
import { PDF_MAX_BYTES, pdfCanStartQuiz, type UploadedPdf } from '@/lib/pdf-upload'
import { pdfTitle, type CustomSource } from '@/lib/practice/paper'
import { plural } from './model'
import type { PaperView } from './Paper'

export type NotesPdf = UploadedPdf & { bytes: number }

/** "2.4 MB", "380 KB". */
export const fileSize = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`)

/** "3, 6 and 10": the pages a PDF's pictures are on. */
export function pageList(pages: number[]): string {
  const u = [...new Set(pages.filter((n) => n > 0))].sort((a, b) => a - b)
  return u.length > 1 ? `${u.slice(0, -1).join(', ')} and ${u[u.length - 1]}` : String(u[0] ?? '')
}

/**
 * Notes or PDF. Pasted notes need NOTES_MIN_LENGTH characters; a PDF is read by
 * /api/extract-pdf (text and pictures, up to 10 MB) and takes the place of the
 * notes while it is there, with an optional focus. Once there is enough, the
 * material is scoped in the background so the quiz has a real name; if that is
 * slow or fails the quiz is still written ("My notes", or the file's name).
 * Every edit calls `onEdit` first.
 */
export function useNotesOrPdf(onEdit: () => void, busy: boolean) {
  const [text, setTextState] = useState('')
  const [pdf, setPdf] = useState<NotesPdf | null>(null)
  const [prompt, setPromptState] = useState('')
  const [reading, setReading] = useState(false)
  const [error, setError] = useState('')
  const [scoped, setScoped] = useState<{ key: string; scope: QuizScope } | null>(null)
  // The material a quiz was last sent with: a name that comes back for it late is dropped.
  const frozen = useRef<string | null>(null)
  const edit = useRef(onEdit)
  edit.current = onEdit
  const busyRef = useRef(busy)
  busyRef.current = busy
  /** A change by the student: a new paper, so lookups count again. Never while a quiz is written. */
  const change = () => {
    frozen.current = null
    if (!busyRef.current) edit.current()
  }

  const notes = normalizeNotes(text)
  const focus = normalizeTopic(prompt)
  const key = pdf ? `pdf:${pdf.filename}:${pdf.text.length}:${focus}` : isUsableNotes(notes) ? `notes:${notes.length}:${notes.slice(0, 200)}` : ''
  const scope = scoped && scoped.key === key ? scoped.scope : null

  useEffect(() => {
    if (!key || scoped?.key === key) return
    let cancelled = false
    const t = window.setTimeout(async () => {
      if (frozen.current === key) return
      try {
        const material = pdf ? (focus ? `Focus: ${focus}\n\n${pdf.text}` : pdf.text) : notes
        // The scope reads only the start of the material; the rest stays in the browser until Create.
        const res = await fetch('/api/quiz-topic/scope', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ notes: material.slice(0, 6000), topic: focus }),
        })
        const data = await res.json().catch(() => ({}))
        // Late for material already sent: the quiz was written under the old name, so the paper keeps it.
        if (cancelled || frozen.current === key || !res.ok || data?.degraded === true) return
        setScoped({ key, scope: sanitizeScope(data?.scope, pdf ? pdfTitle(pdf.filename) : 'My notes') })
      } catch {
        // An offer only: the quiz is named by the file, or "My notes".
      }
    }, 1500)
    return () => {
      cancelled = true
      window.clearTimeout(t)
    }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  const setText = useCallback((v: string) => {
    change()
    setTextState(v.slice(0, NOTES_MAX_LENGTH))
  }, [])
  const setPrompt = useCallback((v: string) => {
    change()
    setPromptState(v.slice(0, TOPIC_MAX_LENGTH))
  }, [])
  const upload = useCallback(async (file: File) => {
    setError('')
    if (file.size > PDF_MAX_BYTES) {
      setError('PDFs must be 10 MB or smaller.')
      return
    }
    setReading(true)
    try {
      const body = new FormData()
      body.set('file', file)
      const res = await fetch('/api/extract-pdf', { method: 'POST', body })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data?.error || 'That PDF could not be read.')
      // Create is off while a PDF is read, so no run can have started on it; if one somehow has, it is not dropped.
      change()
      setPdf({
        filename: String(data.filename || file.name),
        text: String(data.text || ''),
        pageCount: Number.isFinite(Number(data.pageCount)) ? Number(data.pageCount) : null,
        truncated: data.truncated === true,
        figures: Array.isArray(data.figures) ? data.figures : [],
        bytes: file.size,
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That PDF could not be read.')
    } finally {
      setReading(false)
    }
  }, [])
  const clearPdf = useCallback(() => {
    change()
    setPdf(null)
    setError('')
  }, [])

  /** Create was pressed with this material: a name still on its way for it is dropped. */
  const freeze = useCallback(() => {
    frozen.current = key
  }, [key])

  // Nothing to create while a PDF is still being read: it would take the notes' place under the run.
  const ok = !reading && (pdf ? pdfCanStartQuiz({ text: pdf.text, figureCount: pdf.figures.length, prompt }) : isUsableNotes(notes))
  const custom: CustomSource | null = !ok
    ? null
    : pdf
      ? { kind: 'pdf', pdf: { filename: pdf.filename, text: pdf.text, figures: pdf.figures }, prompt, ...(scope ? { scope } : {}) }
      : { kind: 'notes', notes: text, ...(scope ? { scope } : {}) }
  return { text, notes, pdf, prompt, reading, error, scope, ok, custom, setText, setPrompt, upload, clearPdf, freeze }
}

export type NotesState = ReturnType<typeof useNotesOrPdf>

/** The paper for notes or a PDF: the file, or the start of the notes. Named by the scope once it is back. */
export function notesView(n: NotesState): PaperView {
  const pdf = n.pdf
  if (pdf) {
    const pages = pdf.pageCount ?? 0
    const figs = pdf.figures.length
    const focus = n.prompt.trim()
    return {
      kind: 'Practice quiz · from your PDF',
      title: n.scope?.topic || pdfTitle(pdf.filename),
      ghost: false,
      meta: [pages ? plural(pages, 'page') : '', figs ? `${plural(figs, 'picture')} can sit beside questions` : 'questions from its text'].filter(Boolean).join(' · '),
      lines: [],
      empty: '',
      ok: n.ok,
      body: (
        <div className="pb-src">
          <PdfThumbs />
          <span className="pb-tl-t"><b>{pdf.filename}</b><span>{fileSize(pdf.bytes)} {'·'} {focus ? `Focus: ${focus}` : 'Whole document'}</span></span>
        </div>
      ),
    }
  }
  const len = n.notes.length
  return {
    ...(n.reading ? { offLabel: 'Create (your PDF is still being read)' } : {}),
    kind: 'Practice quiz · from your notes',
    title: n.scope?.topic || 'Your notes',
    ghost: !len,
    meta: len ? `${len.toLocaleString()} characters${len < NOTES_MIN_LENGTH ? ` · needs ${NOTES_MIN_LENGTH}` : ''}` : 'Paste notes or drop a PDF on the left',
    lines: [],
    empty: 'Your notes or PDF lands here',
    ok: n.ok,
    body: len ? (
      <div className="pb-src pb-src-notes"><span className="pb-nq">{n.notes.slice(0, 150)}{len > 150 ? '…' : ''}</span></div>
    ) : undefined,
  }
}

/** Three pages, fanned: a PDF on the paper and in its card. */
export function PdfThumbs() {
  return (
    <span className="pb-thumbs" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <i key={i} style={{ transform: `translate(${i * 7}px, ${i * -3}px) rotate(${(i - 1) * 5}deg)` }}>
          <svg viewBox="0 0 30 40" width="26" height="34">
            <rect width="30" height="40" rx="3" fill="#fff" />
            <rect x="4" y="5" width="22" height="3" rx="1.5" fill="#C9D3DC" />
            <rect x="4" y="11" width="16" height="3" rx="1.5" fill="#C9D3DC" />
            {i === 2 && <rect x="4" y="18" width="22" height="14" rx="2" fill="#B5DCF3" />}
          </svg>
        </i>
      ))}
    </span>
  )
}

/** One page of the PDF, a picture on it when one was found there. */
function Page({ pic }: { pic: boolean }) {
  return (
    <i className={pic ? 'pb-pic' : undefined}>
      <svg viewBox="0 0 30 40" aria-hidden="true">
        <rect width="30" height="40" rx="3" fill="#fff" />
        <rect x="4" y="5" width="22" height="2.6" rx="1.3" fill="#C9D3DC" />
        <rect x="4" y="10" width="17" height="2.6" rx="1.3" fill="#DCE3E9" />
        <rect x="4" y="15" width="20" height="2.6" rx="1.3" fill="#DCE3E9" />
        {pic ? (
          <>
            <rect x="4" y="21" width="22" height="13" rx="2" fill="#7CC3EE" />
            <circle cx="10" cy="26" r="2.4" fill="#fff" />
            <path d="M6 33 L13 27 L18 31 L22 28 L26 33 Z" fill="#0C86CE" />
          </>
        ) : (
          <>
            <rect x="4" y="21" width="22" height="2.6" rx="1.3" fill="#DCE3E9" />
            <rect x="4" y="26" width="15" height="2.6" rx="1.3" fill="#DCE3E9" />
          </>
        )}
      </svg>
    </i>
  )
}

/** The drop zone's picture: a PDF with an arrow going up. */
function PicFolder() {
  return (
    <svg viewBox="0 0 120 100" width="84" height="70" aria-hidden="true">
      <rect x="22" y="14" width="56" height="70" rx="7" fill="rgba(10,60,100,.14)" transform="translate(4 5)" />
      <rect x="22" y="14" width="56" height="70" rx="7" fill="#fff" />
      <path d="M32 30 H66 M32 40 H68 M32 50 H58" stroke="#B5DCF3" strokeWidth="4" strokeLinecap="round" />
      <rect x="28" y="58" width="34" height="16" rx="4" fill="#E0662B" />
      <text x="45" y="70" textAnchor="middle" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="11" fontWeight="800" fill="#fff">PDF</text>
      <circle cx="88" cy="66" r="17" fill="#0C86CE" />
      <path d="M88 74 V58 M81 64 L88 57 L95 64" stroke="#fff" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

const MAX_PAGES = 24

export default function NotesOrPdf({ n, busy }: { n: NotesState; busy: boolean }) {
  const [drag, setDrag] = useState(false)
  const len = n.notes.length
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDrag(false)
    const file = e.dataTransfer.files?.[0]
    if (file && !busy && !n.reading) void n.upload(file)
  }
  const pdf = n.pdf
  const picPages = pdf ? new Set(pdf.figures.map((f) => f.page)) : new Set<number>()
  const pages = pdf?.pageCount ?? 0
  return (
    <div className="pb-nts">
      <div className="pb-np">
        <p className="pb-col-h" id="pb-notes-h">Paste your notes</p>
        <div className="pb-ta">
          <textarea
            aria-labelledby="pb-notes-h"
            aria-describedby="pb-ncnt"
            value={n.text}
            onChange={(e) => n.setText(e.target.value)}
            readOnly={busy}
            maxLength={NOTES_MAX_LENGTH}
            placeholder="Paste or type your notes here. A paragraph or more works best."
          />
          <span id="pb-ncnt" className={`pb-ncnt${len >= NOTES_MIN_LENGTH ? ' pb-ok-c' : ''}`}>
            {len >= NOTES_MIN_LENGTH ? <><Check aria-hidden="true" />{len.toLocaleString()} characters</> : `${len} of ${NOTES_MIN_LENGTH} characters`}
          </span>
        </div>
      </div>
      <div className="pb-npdf">
        <p className="pb-col-h" id="pb-pdf-h">Or a PDF</p>
        {pdf ? (
          <div className="pb-dz pb-has">
            <div className="pb-pdfc">
              <PdfThumbs />
              <span className="pb-tl-t"><b>{pdf.filename}</b><span>{fileSize(pdf.bytes)}{pages ? ` · ${plural(pages, 'page')}` : ''}</span></span>
              <button type="button" className="pb-xs" aria-label="Remove the PDF" disabled={busy} onClick={n.clearPdf}><X aria-hidden="true" /></button>
            </div>
            {pages > 0 && (
              <span className="pb-pages" aria-hidden="true">
                {Array.from({ length: Math.min(pages, MAX_PAGES) }, (_, i) => <Page key={i} pic={picPages.has(i + 1)} />)}
              </span>
            )}
            <p className="pb-pcap">
              {pdf.figures.length
                ? <><b>{plural(pdf.figures.length, 'picture')} found</b>{picPages.size ? ` on ${picPages.size === 1 ? 'page' : 'pages'} ${pageList([...picPages])}` : ''}. They can sit beside the questions.</>
                : <>No pictures in it. <b>Questions come from its text.</b></>}
              {pages > MAX_PAGES ? ` The first ${MAX_PAGES} pages are shown.` : ''}
              {pdf.truncated ? ' It is long, so the first part of its text is used.' : ''}
            </p>
          </div>
        ) : (
          <label
            className={`pb-drop${drag ? ' pb-dragging' : ''}`}
            onDragOver={(e) => { e.preventDefault(); if (!busy) setDrag(true) }}
            onDragLeave={() => setDrag(false)}
            onDrop={onDrop}
          >
            <input
              type="file"
              accept="application/pdf,.pdf"
              aria-labelledby="pb-pdf-h"
              aria-describedby="pb-dz-s"
              disabled={busy || n.reading}
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void n.upload(file)
              }}
            />
            <span className="pb-dz">
              {n.reading ? (
                <span className="pb-dz-busy" role="status"><Loader2 aria-hidden="true" />Reading your PDF{'…'}</span>
              ) : (
                <>
                  <PicFolder />
                  <b>Drop a PDF here</b>
                  <span id="pb-dz-s">or <u>choose one</u> {'·'} up to 10 MB</span>
                </>
              )}
            </span>
          </label>
        )}
        {n.error && <p className="pb-nerr" role="alert">{n.error}</p>}
        {pdf && (
          <label className="pb-focus">
            <span>Anything to focus on? <i>optional</i></span>
            <input value={n.prompt} onChange={(e) => n.setPrompt(e.target.value)} readOnly={busy} maxLength={TOPIC_MAX_LENGTH} placeholder="e.g. limiting factors" autoComplete="off" />
          </label>
        )}
      </div>
    </div>
  )
}
