import { describe, expect, it } from 'vitest'
import { READY_LESSONS, READY_QUIZZES, readyLessonsFor, readyLevelFor } from './index'
import { loadReadyLesson, loadReadyQuiz, readyStation, readySteps } from './content'
import { verifyBundleCode } from '@/lib/studylab/stationBundle'
import { stationVersion } from '@/lib/studylab/stationJobs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { LatexText } from '@/lib/latex-text'
import { SafeLatex } from '@/components/studylab/canvasShared'

/** Every text with a formula or bold in it, drawn by the component the student sees: what fails there shows as raw code. */
function badMaths(value: unknown, draw: typeof SafeLatex | typeof LatexText): string[] {
  if (typeof value === 'string') {
    if (!/[$*]/.test(value)) return []
    const seen = renderToStaticMarkup(createElement(draw as typeof SafeLatex, null, value)).replace(/<annotation[\s\S]*?<\/annotation>/g, '').replace(/<span class="sr-only">[\s\S]*$/, '').replace(/<[^>]*>/g, '')
    return /[\\$]|\*\*/.test(seen) ? [value.slice(0, 120)] : []
  }
  return value && typeof value === 'object' ? Object.entries(value).flatMap(([k, v]) => (k === 'payload' && (v as { variable?: unknown }).variable ? [] : badMaths(v, draw))) : []
}

describe('the ready-made quizzes', () => {
  it('has one for each class and subject, each for its own chapter', () => {
    expect(READY_QUIZZES).toHaveLength(30)
    expect(new Set(READY_QUIZZES.map((q) => q.topicId)).size).toBe(30)
  })
  it.each(READY_QUIZZES.map((q) => q.id))('%s can be sat', async (id) => {
    const quiz = (await loadReadyQuiz(id))!
    expect(quiz.questions).toHaveLength(10)
    const at = [0, 0, 0, 0]
    for (const q of quiz.questions as { question: string; options: string[]; correct_answer: number; explanation: string; image_url?: string; diagram_svg?: string }[]) {
      expect(new Set(q.options).size, q.question).toBe(4)
      expect(q.explanation.length, q.question).toBeGreaterThan(20)
      // An explanation is read under shuffled options: it never names one by its letter.
      expect(q.explanation, q.question).not.toMatch(/\b[Oo]ptions? [A-D]\b/)
      if (/look at the (diagram|graph|photograph|picture|chart|spreadsheet)/i.test(q.question)) expect(q.image_url ?? q.diagram_svg, q.question).toBeTruthy()
      at[q.correct_answer]++
    }
    expect(Math.max(...at)).toBeLessThanOrEqual(4)
    expect(badMaths(quiz.questions, LatexText)).toEqual([])
  })
})

describe('the ready-made lessons', () => {
  it.each(READY_LESSONS.map((l) => l.id))('%s passes the checks a written lesson must pass', async (id) => {
    const lesson = (await loadReadyLesson(id))!
    const steps = readySteps(lesson)
    expect(steps).toHaveLength(3)
    for (const [i, b] of lesson.bundles.entries()) {
      const verdict = verifyBundleCode(b)
      expect(verdict.ok ? [] : [`${b.stepId} ${verdict.pass}`, ...verdict.reasons]).toEqual([])
      const version = stationVersion({ title: steps[i].title, goal: steps[i].goal, position: i, subject: lesson.subject })
      expect(await readyStation(steps[i].id, version)).toBe(b)
      // Practice that a model has to mark would cost a call and make the student wait.
      const p = b.practice.action as { type: string; question?: unknown }
      expect(p.type === 'createActivity' || !!p.question, `${b.stepId} practice`).toBe(true)
    }
    expect(badMaths(lesson.bundles, SafeLatex)).toEqual([])
  })
  it('finds nothing for a step that was not written ahead', async () => {
    expect(await readyStation('step-1', 'nope')).toBeNull()
  })
})

describe('who has them', () => {
  it('is Rwanda S1 to S6 on its own syllabus', () => {
    expect(readyLevelFor({ class: 'Grade 8', country: 'RW', curriculum: 0 })).toBe('junior')
    expect(readyLevelFor({ class: 'Grade 10', country: 'Rwanda', curriculum: null })).toBe('senior')
    expect(readyLevelFor({ class: 'Grade 8', country: 'RW', curriculum: 1 })).toBeNull()
    expect(readyLevelFor({ class: 'Grade 5', country: 'RW', curriculum: 0 })).toBeNull()
    expect(readyLevelFor({ class: 'SS2', country: 'NG', curriculum: null })).toBeNull()
    expect(readyLevelFor({ class: 'Grade 12', country: 'RW', curriculum: 0, education_level: 'university' })).toBeNull()
    expect(readyLevelFor(null)).toBeNull()
  })
  it('puts their own subjects first', () => {
    expect(readyLessonsFor('senior', ['Chemistry']).map((l) => l.id)[0]).toBe('chemistry-senior')
    expect(readyLessonsFor('junior', ['ICT'])[0].id).toBe('computing-junior')
    expect(readyLessonsFor('senior')).toHaveLength(5)
  })
})
