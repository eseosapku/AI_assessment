import { describe, it, expect } from 'vitest'
import { buildResultsModel } from './model'
import { buildReportHtml } from './print-report'

describe('buildReportHtml', () => {
  const model = buildResultsModel({
    questions: [
      { type: 'mcq', question: 'Is 2 < 3?', options: ['yes', 'no'], correct_answer: 0, explanation: 'It is.', topic_label: 'Number' },
      { type: 'longform', question: 'Explain <b>why</b>', marks: 2, marking_criteria: ['a', 'b'], model_answer: 'Because.', topic_label: 'Number' },
    ],
    mcqAnswers: { 0: 1 },
    writtenAnswers: { 1: 'my answer' },
    writtenGrades: { 1: { marks_awarded: 1, marks_total: 2, criteria_results: [{ criterion: 'a', met: true, relevant_quote: null, note: 'ok' }], general_feedback: 'Half.' } },
    title: 'Maths <quiz>',
    subject: 'Maths',
    feedback: '**What you did well**\n✅ Tried hard.',
  })
  const html = buildReportHtml(model)

  it('prints the grade, the marks and every question', () => {
    expect(html).toContain('1 of 3 marks')
    expect(html).toContain('Question 1 · Number')
    expect(html).toContain('Question 2 · Number')
    expect(html).toContain('Full-marks answer:</strong> Because.')
    expect(html).toContain('What went well')
  })

  it('escapes what the questions and title contain', () => {
    expect(html).toContain('Maths &lt;quiz&gt;')
    expect(html).toContain('Explain &lt;b&gt;why&lt;/b&gt;')
    expect(html).not.toContain('<b>why</b>')
  })

  it('states the grade boundaries', () => {
    expect(html).toContain('Grade boundaries: A+ 90%+')
  })
})
