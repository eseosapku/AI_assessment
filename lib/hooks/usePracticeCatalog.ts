'use client'

import { useEffect, useMemo, useState } from 'react'
import type { PracticeBook, PracticeChapter } from '@/app/api/practice/catalog/route'
import { buildRack, type RackChapter, type RackTray } from '@/lib/studylab/rack'
import { chapterTileLabel, type TileLabel } from '@/components/studylab/gapmap/model'
import type { ClassChoice } from '@/lib/student-class'

export type CatalogChapter = PracticeChapter & { label: TileLabel | null; gap: boolean }
export type CatalogBook = Omit<PracticeBook, 'chapters'> & { chapters: CatalogChapter[] }

/**
 * The class's books with each chapter's Gap Maps state on it, matched by topic
 * id. A chapter nobody has tried has no label; a typed topic (negative id) has
 * no chapter to sit on.
 */
export function mergeStates(books: PracticeBook[], trays: RackTray[]): CatalogBook[] {
  const byTopic = new Map<number, RackChapter>()
  for (const t of trays) {
    for (const c of t.chapters) {
      if (c.ownTopic || c.topicId <= 0) continue
      byTopic.set(c.topicId, c)
    }
  }
  return books.map((b) => ({
    ...b,
    chapters: b.chapters.map((ch) => {
      const rc = byTopic.get(ch.id)
      return { ...ch, label: rc ? chapterTileLabel(rc) : null, gap: rc?.state === 'gap' }
    }),
  }))
}

type Load<T> = { data: T; loading: boolean; error: string | null }

/** The active class's books (Task 3's catalog) and the student's Gap Maps states, merged. */
export function usePracticeCatalog(active: ClassChoice, userId: string | null | undefined) {
  const [catalog, setCatalog] = useState<Load<PracticeBook[]>>({ data: [], loading: true, error: null })
  const [trays, setTrays] = useState<Load<RackTray[]>>({ data: [], loading: true, error: null })
  const { className, curriculum } = active

  useEffect(() => {
    const ctrl = new AbortController()
    setCatalog((c) => ({ ...c, loading: true, error: null }))
    const url = `/api/practice/catalog?class_name=${encodeURIComponent(className)}&curriculum=${curriculum}`
    fetch(url, { signal: ctrl.signal })
      .then(async (res) => {
        const json = await res.json().catch(() => null)
        if (!res.ok) throw new Error(json?.error || 'Could not load your books.')
        setCatalog({ data: Array.isArray(json?.books) ? json.books : [], loading: false, error: null })
      })
      .catch((err) => {
        if (ctrl.signal.aborted) return
        setCatalog({ data: [], loading: false, error: err?.message || 'Could not load your books.' })
      })
    return () => ctrl.abort()
  }, [className, curriculum])

  useEffect(() => {
    if (!userId) return
    const ctrl = new AbortController()
    fetch(`/api/studylab/gap-map?user_id=${encodeURIComponent(userId)}`, { signal: ctrl.signal })
      .then(async (res) => {
        const json = await res.json().catch(() => null)
        // States are a bonus: without them every chapter is simply untested.
        const textbooks = res.ok && Array.isArray(json?.data?.textbooks) ? json.data.textbooks : []
        setTrays({ data: buildRack(textbooks), loading: false, error: res.ok ? null : 'states' })
      })
      .catch(() => {
        if (ctrl.signal.aborted) return
        setTrays({ data: [], loading: false, error: 'states' })
      })
    return () => ctrl.abort()
  }, [userId])

  const books = useMemo(() => mergeStates(catalog.data, trays.data), [catalog.data, trays.data])
  const hasResults = useMemo(() => trays.data.some((t) => t.triedCount > 0), [trays.data])

  return {
    books,
    /** The Gap Map's trays the states came from (Home reads each gap's score here). */
    trays: trays.data,
    loading: catalog.loading,
    statesLoading: trays.loading,
    error: catalog.error,
    hasResults,
  }
}
