/**
 * Quizzes and lessons written and checked ahead of time: a new student's first quiz and free lesson
 * open at once and cost no model call. This file is the list only, so pages can use it; the content
 * is read by `lib/ready/content.ts`, on the server.
 */
import list from '../../data/ready/index.json'
import { deriveGradeFromClassName } from '@/lib/school-class-options'
import { normalizeCountry } from '@/lib/countries'

export type ReadyLevel = 'junior' | 'senior'
export interface ReadyQuizEntry { id: string; title: string; subject: string; textbookId: number; topicId: number }
export interface ReadyLessonEntry { id: string; title: string; subject: string; level: ReadyLevel; versions: string[] }

export const READY_QUIZZES = list.quizzes as ReadyQuizEntry[]
export const READY_LESSONS = list.lessons as ReadyLessonEntry[]

export const readyQuizFor = (topicId: number | null | undefined): ReadyQuizEntry | null => READY_QUIZZES.find((q) => q.topicId === topicId) ?? null

/** The ready quiz in any of these books (a class can list a subject's coursebook and its workbook). */
export const readyQuizIn = (textbookIds: readonly number[]): ReadyQuizEntry | null => READY_QUIZZES.find((q) => textbookIds.includes(q.textbookId)) ?? null

export const firstQuizHref = (topicId: number) => `/practice/first?chapter=${topicId}`

/** S1 to S3 is junior and S4 to S6 senior, on Rwanda's own syllabus; no other class has ready lessons yet. */
export function readyLevelFor(user: { class?: string | null; country?: string | null; curriculum?: number | null; education_level?: string | null } | null | undefined): ReadyLevel | null {
  if (!user?.class || user.education_level === 'university') return null
  const curriculum = user.curriculum ?? (normalizeCountry(user.country) === 'RW' ? 0 : null)
  const grade = curriculum === 0 ? deriveGradeFromClassName(user.class) : null
  if (grade === null || grade < 7 || grade > 12) return null
  return grade <= 9 ? 'junior' : 'senior'
}

/** The level's lessons, the student's own subjects first. */
export function readyLessonsFor(level: ReadyLevel, subjects: readonly string[] = []): ReadyLessonEntry[] {
  const own = subjects.map((s) => s.trim().toLowerCase()).filter(Boolean)
  const mine = (l: ReadyLessonEntry) => own.some((s) => s.startsWith(l.subject.toLowerCase().slice(0, 4)) || (l.id.startsWith('computing') && /comput|ict/.test(s)))
  const all = READY_LESSONS.filter((l) => l.level === level)
  return [...all.filter(mine), ...all.filter((l) => !mine(l))]
}
