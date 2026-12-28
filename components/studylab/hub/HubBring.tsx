'use client'

import { useState, type DragEvent, type ReactNode } from 'react'
import { BookOpen, Camera, ClipboardPaste, PencilLine, Upload } from 'lucide-react'
import { NOTES_ACCEPT } from '@/lib/studylab/documents/read'
import { stagePart, stageWords, type NotesStage } from '@/components/studylab/notes/useNotesUpload'
import s from './hub.module.css'

export type BringKind = 'notes' | 'homework'

/** What a student can bring as homework: the page it is on, whatever it is saved as. */
export const HOMEWORK_ACCEPT = 'image/*,application/pdf,.pdf,text/plain,.txt,.docx,.pptx'

/**
 * The two things a student brings here, side by side so neither is taken for
 * the other: something to learn from, and something they have been set to do.
 */
export function HubBring({
  busy,
  notesStage,
  onNotesFiles,
  onHomeworkFile,
  onPaste,
  onCancelNotes,
}: {
  busy: boolean
  notesStage: NotesStage | null
  onNotesFiles: (files: File[]) => void
  onHomeworkFile: (file: File, photo: boolean) => void
  onPaste: (kind: BringKind) => void
  onCancelNotes: () => void
}) {
  return (
    <div className={s.bring}>
      <Card
        kind="notes"
        data-tour="learnspace-notes"
        icon={<BookOpen aria-hidden />}
        title="Learn from your notes"
        say="Slides, a PDF, a Word file or pages of your book. Kana teaches you what’s in them."
        busy={busy}
        onDrop={onNotesFiles}
      >
        {notesStage ? (
          <div className={s.reading} role="status">
            <span>{stageWords(notesStage)}</span>
            <i aria-hidden><i style={{ transform: `scaleX(${stagePart(notesStage)})` }} /></i>
            <button type="button" className={s.lnk} onClick={onCancelNotes}>Stop</button>
          </div>
        ) : (
          <Ways busy={busy} accept={NOTES_ACCEPT} many label="your notes" onFiles={(f) => onNotesFiles(f)} onPaste={() => onPaste('notes')} />
        )}
      </Card>
      <Card
        kind="homework"
        data-tour="learnspace-homework"
        icon={<PencilLine aria-hidden />}
        title="Get help with homework"
        say="Questions you’ve been set. Kana helps you work them out yourself, one at a time."
        busy={busy}
        onDrop={(f) => f[0] && onHomeworkFile(f[0], false)}
      >
        <Ways busy={busy} accept={HOMEWORK_ACCEPT} label="your homework" onFiles={(f, photo) => onHomeworkFile(f[0], photo)} onPaste={() => onPaste('homework')} />
      </Card>
    </div>
  )
}

function Card({ kind, 'data-tour': tour, icon, title, say, busy, onDrop, children }: {
  kind: BringKind
  'data-tour': string
  icon: ReactNode
  title: string
  say: string
  busy: boolean
  onDrop: (files: File[]) => void
  children: ReactNode
}) {
  const [over, setOver] = useState(false)
  const files = (e: DragEvent) => e.dataTransfer.types.includes('Files')
  return (
    <section
      className={s.card}
      data-kind={kind}
      data-drop={over}
      aria-labelledby={`hub-${kind}`}
      data-tour={tour}
      onDragOver={(e) => {
        if (!files(e)) return
        e.preventDefault()
        if (!busy) setOver(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false)
      }}
      onDrop={(e) => {
        if (!files(e)) return
        e.preventDefault()
        setOver(false)
        if (!busy && e.dataTransfer.files.length) onDrop([...e.dataTransfer.files])
      }}
    >
      <h2 id={`hub-${kind}`}><span className={s.cardIcon}>{icon}</span>{title}</h2>
      <p>{say}</p>
      {children}
    </section>
  )
}

function Ways({ busy, accept, many = false, label, onFiles, onPaste }: {
  busy: boolean
  accept: string
  many?: boolean
  label: string
  onFiles: (files: File[], photo: boolean) => void
  onPaste: () => void
}) {
  const pick = (photo: boolean) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = [...(e.target.files ?? [])]
    e.target.value = ''
    if (chosen.length) onFiles(chosen, photo)
  }
  return (
    <div className={s.ways}>
      <label className={s.up} aria-disabled={busy}>
        <Upload aria-hidden />
        File
        <input type="file" accept={accept} disabled={busy} onChange={pick(false)} aria-label={`Choose a file with ${label}`} />
      </label>
      <label className={s.up} aria-disabled={busy}>
        <Camera aria-hidden />
        {many ? 'Photos' : 'Photo'}
        <input type="file" accept="image/*" multiple={many} {...(many ? {} : { capture: 'environment' as const })} disabled={busy} onChange={pick(true)} aria-label={`Add photos of ${label}`} />
      </label>
      <button type="button" className={s.up} onClick={onPaste} aria-disabled={busy} aria-label={`Paste ${label}`}>
        <ClipboardPaste aria-hidden />
        Paste
      </button>
    </div>
  )
}

/** Dropped on the box or pasted out of the blue: only the student knows which it is. */
export function WhichIsIt({ name, onPick, onDrop }: { name: string; onPick: (kind: BringKind) => void; onDrop: () => void }) {
  return (
    <div className={s.which} role="group" aria-labelledby="hub-which">
      <p id="hub-which">
        What is <b>{name}</b>?
        <button type="button" className={s.lnk} onClick={onDrop}>Never mind</button>
      </p>
      <div className={s.whichTwo}>
        <button type="button" autoFocus onClick={() => onPick('notes')}>
          <BookOpen aria-hidden />
          <span><b>Something to learn</b>Kana teaches you what’s in it</span>
        </button>
        <button type="button" onClick={() => onPick('homework')}>
          <PencilLine aria-hidden />
          <span><b>Homework</b>Kana helps you work it out</span>
        </button>
      </div>
    </div>
  )
}
