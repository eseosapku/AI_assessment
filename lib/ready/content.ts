/** What the ready-made quizzes and lessons hold. Server only: the answers are in here. */
import type { StationBundle } from '@/lib/studylab/stationBundle'
import type { LessonStep } from '@/lib/studylab/lessonRun'
import { READY_LESSONS, READY_QUIZZES } from './index'

export interface ReadyQuiz {
  id: string
  subject: string
  title: string
  textbook_id: number
  topic_ids: number[]
  estimated_time: number
  questions: Record<string, unknown>[]
}
export interface ReadyLesson {
  id: string
  title: string
  subject: string
  steps: { title: string; goal: string }[]
  bundles: StationBundle[]
}

export async function loadReadyQuiz(id: string): Promise<ReadyQuiz | null> {
  if (!READY_QUIZZES.some((q) => q.id === id)) return null
  return (await import(`../../data/ready/quizzes/${id}.json`)).default as unknown as ReadyQuiz
}

export async function loadReadyLesson(id: string): Promise<ReadyLesson | null> {
  if (!READY_LESSONS.some((l) => l.id === id)) return null
  return (await import(`../../data/ready/lessons/${id}.json`)).default as unknown as ReadyLesson
}

export function readySteps(lesson: ReadyLesson): LessonStep[] {
  return lesson.steps.map((s, i) => ({ id: lesson.bundles[i].stepId, title: s.title, goal: s.goal, status: 'pending', cardIds: [] }))
}

/** The written station for a step, found by the version it was written for. */
export async function readyStation(stepId: string, version: string): Promise<StationBundle | null> {
  const entry = READY_LESSONS.find((l) => l.versions.includes(version))
  const lesson = entry ? await loadReadyLesson(entry.id) : null
  return lesson?.bundles.find((b) => b.version === version && b.stepId === stepId) ?? null
}
