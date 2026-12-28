import { placeOf, type LessonPlace } from '../hubLessons'
import type { DocSection } from './types'

/** A lesson started on a part, as the outline page is told about it. */
export interface PartLesson {
  id: string
  section: string
  status: string
  phase: string | null
  step_index: number | null
  steps: number
}

export type PartPlace = { kind: 'new' | 'completed' } | { kind: 'underway'; at: number; total: number | null }

/** Where a part stands: the furthest of its lessons, and the one to open for it. */
export function partPlace(section: string, lessons: readonly PartLesson[]): { place: PartPlace; lessonId: string | null } {
  const own = lessons.filter((l) => l.section === section)
  const placed = own.map((l) => ({ l, place: placeOfPart(l) }))
  const best = placed.find((p) => p.place.kind === 'completed') ?? placed.find((p) => p.place.kind === 'underway') ?? placed[0]
  if (!best) return { place: { kind: 'new' }, lessonId: null }
  const { place } = best
  return {
    place: place.kind === 'underway' ? { kind: 'underway', at: place.at, total: place.total } : { kind: place.kind },
    lessonId: best.l.id,
  }
}

function placeOfPart(l: PartLesson): LessonPlace {
  return placeOf({
    id: l.id, title: '', subject: null, origin: 'document', current_step: 0, created_at: '', updated_at: '',
    status: l.status, phase: l.phase, step_index: l.step_index,
    steps: Array.from({ length: l.steps }, () => ({ title: '', status: 'pending' as const })),
  })
}

/** The part to do next: one already started, else the first not finished. Null when all are. */
export function nextPart(sections: readonly DocSection[], lessons: readonly PartLesson[]): string | null {
  const places = sections.map((s) => ({ id: s.id, kind: partPlace(s.id, lessons).place.kind }))
  return (places.find((p) => p.kind === 'underway') ?? places.find((p) => p.kind === 'new'))?.id ?? null
}
