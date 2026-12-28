'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { notesFromText, readNotes, UnreadableFile, type ReadProgress } from '@/lib/studylab/documents/read'
import { isPaymentRequiredResponse } from '@/lib/subscription'
import type { ReadDocument } from '@/lib/studylab/documents/types'

export type NotesStage = { kind: 'reading'; progress: ReadProgress | null } | { kind: 'outlining' }

/**
 * Takes a file, photos or pasted notes from the student's hands to its outline
 * page. The file is read here in the browser; only its words are sent.
 */
export function useNotesUpload(userId: string, onNeedsPlan: () => void) {
  const router = useRouter()
  const [stage, setStage] = useState<NotesStage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const running = useRef<AbortController | null>(null)
  useEffect(() => () => running.current?.abort(), [])

  const run = useCallback(async (read: (signal: AbortSignal) => Promise<ReadDocument>) => {
    running.current?.abort()
    const ctrl = new AbortController()
    running.current = ctrl
    setError(null)
    setStage({ kind: 'reading', progress: null })
    try {
      const doc = await read(ctrl.signal)
      if (ctrl.signal.aborted) return
      setStage({ kind: 'outlining' })
      const res = await fetch('/api/studylab/documents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: userId, ...doc }),
        signal: ctrl.signal,
      })
      const json = await res.json().catch(() => null)
      if (isPaymentRequiredResponse(res.status, json)) {
        setStage(null)
        setError(json?.error ?? null)
        onNeedsPlan()
        return
      }
      if (!res.ok || !json?.data?.id) throw new UnreadableFile(json?.error || 'Couldn’t save that just now. Try again.')
      router.push(`/studylab/notes/${json.data.id}`)
      // The stage stays up until the page changes: nothing flashes back.
    } catch (e) {
      if (ctrl.signal.aborted) return
      if (!(e instanceof UnreadableFile)) console.warn('Notes not read:', e)
      setStage(null)
      setError(e instanceof UnreadableFile ? e.message : 'Couldn’t open that file. Try saving it as a PDF, or take photos of the pages.')
    }
  }, [userId, onNeedsPlan, router])

  const readImage = useCallback(async (image: string) => {
    const res = await fetch('/api/studylab/documents/page-text', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: userId, image }),
    })
    const json = await res.json().catch(() => null)
    return res.ok ? String(json?.text ?? '') : ''
  }, [userId])

  const addFiles = useCallback((files: File[]) => run((signal) => readNotes(files, { readImage, signal, onProgress: (progress) => !signal.aborted && setStage({ kind: 'reading', progress }) })), [run, readImage])
  const addText = useCallback((text: string) => run(async () => {
    const doc = notesFromText(text)
    // Named from its first line, as a student would call it.
    return { ...doc, name: text.trim().split('\n')[0].trim().slice(0, 80) || doc.name }
  }), [run])
  const cancel = useCallback(() => {
    running.current?.abort()
    setStage(null)
  }, [])

  return { stage, error, setError, addFiles, addText, cancel }
}

export function stageWords(stage: NotesStage): string {
  if (stage.kind === 'outlining') return 'Working out the parts'
  const p = stage.progress
  if (!p || !p.of) return 'Opening it'
  return p.word === 'photo' ? `Reading photo ${Math.min(p.at + 1, p.of)} of ${p.of}` : `Reading ${p.word} ${p.at} of ${p.of}`
}

/** How far along the bar is. Reading is most of the wait; the outline is the rest. */
export function stagePart(stage: NotesStage): number {
  if (stage.kind === 'outlining') return 0.86
  const p = stage.progress
  return p && p.of ? 0.05 + 0.75 * (p.at / p.of) : 0.05
}
