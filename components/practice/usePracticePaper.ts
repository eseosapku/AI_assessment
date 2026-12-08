'use client'

import { useCallback, useRef, useState } from 'react'
import { DEFAULT_SETTINGS, addChapter, withStyle, type Paper, type PaperLine, type PaperSettings, type Style } from '@/lib/practice/paper'
import type { CatalogBook, CatalogChapter } from '@/lib/hooks/usePracticeCatalog'
import type { PartsInfo } from './ChapterGrid'

const tidyPart = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim().replace(/\s*\.$/, '')

/**
 * What is on the paper (Task 4's model), the chapter whose parts are open, and
 * each chapter's parts as they load. Every change the student makes calls
 * `onChange` first, so a quiz being written or ready is dropped.
 */
export function usePracticePaper(onChange: () => void) {
  const [paper, setPaperState] = useState<Paper>({ lines: [], settings: DEFAULT_SETTINGS })
  const [note, setNote] = useState<string | null>(null)
  const [openId, setOpenId] = useState<number | null>(null)
  const [parts, setParts] = useState<Map<number, PartsInfo>>(() => new Map())
  const paperRef = useRef(paper)
  const partsRef = useRef(parts)
  const changed = useRef(onChange)
  changed.current = onChange
  // Practice's own count and answers, kept while the paper is in exam style.
  const remembered = useRef<PaperSettings | undefined>(undefined)

  const setPaper = useCallback((next: Paper) => {
    paperRef.current = next
    setPaperState(next)
  }, [])

  const loadParts = useCallback((bookId: number, chapterId: number) => {
    if (partsRef.current.has(chapterId)) return
    const put = (info: PartsInfo) => {
      partsRef.current = new Map(partsRef.current).set(chapterId, info)
      setParts(partsRef.current)
    }
    put({ loading: true, parts: [] })
    fetch(`/api/subtopics?topic_id=${chapterId}&textbook_id=${bookId}`)
      .then((r) => (r.ok ? r.json() : { data: [] }))
      .catch(() => ({ data: [] }))
      .then((json) => {
        const list = (Array.isArray(json?.data) ? json.data : [])
          .map((s: { id: unknown; name: unknown }) => ({ id: Number(s.id), name: tidyPart(s.name) }))
          .filter((s: { id: number; name: string }) => s.id > 0 && s.name)
        put({ loading: false, parts: list })
        const p = paperRef.current
        if (p.lines.some((l) => l.chapterId === chapterId && l.partCount !== list.length)) {
          setPaper({ ...p, lines: p.lines.map((l) => (l.chapterId === chapterId ? { ...l, partCount: list.length } : l)) })
        }
      })
  }, [setPaper])

  const lineFor = (book: CatalogBook, chapter: CatalogChapter): PaperLine => ({
    bookId: book.id,
    subject: book.subject,
    chapterId: chapter.id,
    chapterName: chapter.name,
    art: chapter.art,
    parts: 'whole',
    partCount: partsRef.current.get(chapter.id)?.parts.length ?? 0,
  })

  /** Tap a chapter: on the paper whole, its parts open; tapped again, its parts close or reopen. */
  const pick = useCallback((book: CatalogBook, chapter: CatalogChapter, openParts: boolean): 'added' | 'toggled' => {
    if (paperRef.current.lines.some((l) => l.chapterId === chapter.id)) {
      setOpenId((o) => (o === chapter.id ? null : chapter.id))
      return 'toggled'
    }
    changed.current()
    const { paper: next, replaced } = addChapter(paperRef.current, lineFor(book, chapter))
    setPaper(next)
    // One book per paper: a chapter from another book starts a new paper, and the page says so.
    setNote(replaced ? `New paper for ${book.title}` : null)
    setOpenId(openParts ? chapter.id : null)
    loadParts(book.id, chapter.id)
    return 'added'
  }, [loadParts, setPaper])

  /** Tick a part (null: the whole chapter). All ticked, or none, is the whole chapter. */
  const part = useCallback((chapterId: number, partId: number | null) => {
    const all = partsRef.current.get(chapterId)?.parts ?? []
    const p = paperRef.current
    const line = p.lines.find((l) => l.chapterId === chapterId)
    if (!line) return
    changed.current()
    let next: PaperLine['parts'] = 'whole'
    if (partId !== null) {
      const cur = new Set(line.parts === 'whole' ? [] : line.parts.map((x) => x.id))
      if (cur.has(partId)) cur.delete(partId)
      else cur.add(partId)
      const picked = all.filter((x) => cur.has(x.id))
      next = picked.length === 0 || picked.length === all.length ? 'whole' : picked
    }
    setPaper({ ...p, lines: p.lines.map((l) => (l.chapterId === chapterId ? { ...l, parts: next, partCount: all.length } : l)) })
  }, [setPaper])

  const unpick = useCallback((chapterId: number) => {
    changed.current()
    const p = paperRef.current
    setPaper({ ...p, lines: p.lines.filter((l) => l.chapterId !== chapterId) })
    setOpenId((o) => (o === chapterId ? null : o))
    setNote(null)
  }, [setPaper])

  /** Put these chapters of one book on the paper in place of what was there (Mix my gaps). */
  const replaceWith = useCallback((book: CatalogBook, chapters: CatalogChapter[]) => {
    changed.current()
    const prev = paperRef.current.lines[0]
    setPaper({ ...paperRef.current, lines: chapters.map((c) => lineFor(book, c)) })
    setNote(prev && prev.bookId !== book.id ? `New paper for ${book.title}` : null)
    setOpenId(null)
    chapters.forEach((c) => loadParts(book.id, c.id))
  }, [loadParts, setPaper])

  const setStyle = useCallback((style: Style) => {
    const p = paperRef.current
    if (p.settings.style === style) return
    changed.current()
    if (style === 'exam') remembered.current = p.settings
    setPaper({ ...p, settings: withStyle(p.settings, style, style === 'practice' ? remembered.current : undefined) })
  }, [setPaper])

  const set = useCallback((patch: Partial<PaperSettings>) => {
    changed.current()
    const p = paperRef.current
    setPaper({ ...p, settings: { ...p.settings, ...patch } })
  }, [setPaper])

  /** Take everything off (a new class means new books); the settings stay. */
  const clear = useCallback(() => {
    if (!paperRef.current.lines.length) return
    changed.current()
    setPaper({ ...paperRef.current, lines: [] })
    setOpenId(null)
    setNote(null)
  }, [setPaper])

  return { paper, note, openId, setOpenId, parts, pick, part, unpick, replaceWith, setStyle, set, clear }
}
