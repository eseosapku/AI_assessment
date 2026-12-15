import { describe, it, expect } from 'vitest'
import {
  buildResultsModel,
  gapMapHref,
  gradeOf,
  kanaLine,
  modelFromQuizAttempt,
  modelFromSavedResult,
  parseFeedbackCards,
  topicsLine,
  type ReviewQuestion,
  type WrittenGrade,
} from './model'

const mcq = (topic: string, correct = 1): ReviewQuestion => ({
  type: 'mcq',
  question: `A ${topic} question`,
  options: ['a', 'b', 'c', 'd'],
  correct_answer: correct,
  explanation: 'Because.',
  topic_label: topic,
})

const written = (topic: string, marks: number): ReviewQuestion => ({
  type: 'longform',
  question: `Explain ${topic}`,
  marks,
  marking_criteria: ['one', 'two', 'three'].slice(0, marks),
  model_answer: 'A model answer.',
  topic_label: topic,
})

const grade = (awarded: number, total: number): WrittenGrade => ({
  marks_awarded: awarded,
  marks_total: total,
  criteria_results: [],
  general_feedback: '',
})

const matchQ = (topic: string): ReviewQuestion => ({
  type: 'interactive',
  kind: 'match',
  question: 'Match them',
  explanation: '',
  marks: 2,
  left_items: ['x', 'y'],
  right_items: ['1', '2'],
  correct_pairs: [
    [0, 0],
    [1, 1],
  ],
  topic_label: topic,
})

// The mockup's "C" paper, as the app stores it: 9 questions, 13 marks, 7 earned.
const paper: ReviewQuestion[] = [
  mcq('Cells'), // Q1 1 mark
  written('States of matter', 1), // Q2
  written('Electricity', 2), // Q3
  written('Electricity', 1), // Q4
  mcq('Forces and motion'), // Q5
  mcq('Reactivity'), // Q6
  written('Enzymes', 2), // Q7
  written('Scientific enquiry', 1), // Q8
  written('Photosynthesis', 3), // Q9
]
const cAnswers = { 0: 1, 4: 2, 5: 1 } // Q1 right, Q5 wrong, Q6 right
const cWritten = { 1: 'condensation', 2: 'R = 15', 3: 'It goes up.', 6: 'ticks', 7: 'temperature', 8: 'More light…' }
const cGrades = { 1: grade(1, 1), 2: grade(2, 2), 3: grade(0, 1), 6: grade(0, 2), 7: grade(1, 1), 8: grade(1, 3) }

describe('buildResultsModel: marks counting', () => {
  const m = buildResultsModel({
    questions: paper,
    mcqAnswers: cAnswers,
    writtenAnswers: cWritten,
    writtenGrades: cGrades,
    title: 'Science: mixed practice',
    subject: 'Science',
  })

  it('counts every mark on the paper and the ones earned', () => {
    expect(m.totalMarks).toBe(13)
    expect(m.earnedMarks).toBe(7)
    expect(m.lostMarks).toBe(6)
    expect(m.percent).toBe(54)
    expect(m.grade).toBe('C')
    expect(m.gradeWord).toBe('Getting there')
  })

  it('marks each question right, part or wrong', () => {
    expect(m.questions.map((r) => r.status)).toEqual(['right', 'right', 'right', 'wrong', 'wrong', 'right', 'wrong', 'right', 'part'])
    expect(m.questions.map((r) => r.label)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9'])
  })

  it('tallies by kind of question', () => {
    expect(m.byKind.mcq).toEqual({ earned: 2, total: 3 })
    expect(m.byKind.written).toEqual({ earned: 5, total: 10 })
    expect(m.byKind.interactive).toEqual({ earned: 0, total: 0 })
  })

  it('cuts one tile per topic, in paper order, a piece per mark', () => {
    expect(m.tiles.map((t) => t.label)).toEqual([
      'Cells',
      'States of matter',
      'Electricity',
      'Forces and motion',
      'Reactivity',
      'Enzymes',
      'Scientific enquiry',
      'Photosynthesis',
    ])
    const elec = m.tiles.find((t) => t.label === 'Electricity')!
    expect(elec.set).toEqual([true, true, false])
    expect(elec.questions).toEqual(['3', '4'])
    const photo = m.tiles.find((t) => t.label === 'Photosynthesis')!
    expect(photo.set).toEqual([true, false, false])
  })

  it('bands topics the way the Gap Map does: a gap under 50%, shaky to 79%, solid from 80%', () => {
    // Electricity: Q3 2/2 and Q4 0/1 average 50% on per-question credit, so shaky, not a gap.
    expect(m.gaps.map((g) => [g.label, g.accuracy])).toEqual([
      ['Enzymes', 0],
      ['Forces and motion', 0],
      ['Photosynthesis', 33],
    ])
    expect(m.tiles.filter((t) => t.isGap).map((t) => t.label).sort()).toEqual(['Enzymes', 'Forces and motion', 'Photosynthesis'])
    expect(m.tiles.find((t) => t.label === 'Electricity')!.band).toBe('shaky')
    expect(m.tiles.find((t) => t.label === 'Cells')!).toMatchObject({ whole: true, band: 'solid' })
    expect(m.counts).toEqual({ solid: 4, shaky: 1, gap: 3 })
  })

  it('orders what to mend by marks lost, then the weaker topic', () => {
    expect(m.toMend.map((t) => [t.label, t.lost])).toEqual([
      ['Enzymes', 2],
      ['Photosynthesis', 2],
      ['Forces and motion', 1],
      ['Electricity', 1],
    ])
  })

  it('links the Gap Map to the weakest gap and this paper', () => {
    const withId = buildResultsModel({ questions: paper, mcqAnswers: cAnswers, writtenAnswers: cWritten, writtenGrades: cGrades, title: 't', subject: 'Science', assessmentId: 'abc' })
    expect(withId.gapMapHref).toBe('/studylab/gap-map?subject=Science&focus=Enzymes&assessment=abc')
  })

  it('has Kana say what went well and where the marks went, naming a tie', () => {
    expect(kanaLine(m)).toBe('You got every mark on Cells. You lost the most marks on Enzymes and Photosynthesis.')
    expect(kanaLine(m, 'teacher')).toBe('They got every mark on Cells. They lost the most marks on Enzymes and Photosynthesis.')
  })
})

describe('buildResultsModel: edge cases', () => {
  it('puts unlabelled questions in one General tile', () => {
    const m = buildResultsModel({ questions: [mcq(''), mcq('  ')], mcqAnswers: { 0: 1, 1: 0 }, title: 'x', subject: 'Maths' })
    expect(m.tiles.map((t) => [t.label, t.set])).toEqual([['General', [true, false]]])
  })

  it('treats an unanswered multiple choice as wrong and not answered', () => {
    const m = buildResultsModel({ questions: [mcq('A')], mcqAnswers: {}, title: 'x', subject: 's' })
    expect(m.questions[0]).toMatchObject({ status: 'wrong', answered: false, earned: 0 })
    expect(m.hasResponses).toBe(false)
  })

  it('reads string-keyed answers as stored in the database', () => {
    const m = buildResultsModel({ questions: [mcq('A', 2)], mcqAnswers: { '0': '2' }, title: 'x', subject: 's' })
    expect(m.questions[0].status).toBe('right')
  })

  it('grades interactive questions when no grade is handed over', () => {
    const m = buildResultsModel({
      questions: [matchQ('Matching')],
      interactiveAnswers: { 0: { kind: 'match', pairs: { 0: 0, 1: 0 } } } as never,
      title: 'x',
      subject: 's',
    })
    expect(m.questions[0]).toMatchObject({ kind: 'interactive', marks: 2 })
    expect(m.questions[0].earned).toBeLessThan(2)
  })

  it('holds the score while written answers are being marked', () => {
    const m = buildResultsModel({ questions: [mcq('A'), written('B', 2)], mcqAnswers: { 0: 1 }, writtenAnswers: { 1: 'x' }, title: 'x', subject: 's', grading: true, percent: 50 })
    expect(m.pending).toBe(true)
    expect(m.percent).toBeNull()
    expect(m.grade).toBeNull()
    expect(m.questions[1].status).toBe('pending')
    expect(kanaLine(m)).toMatch(/still marking/)
  })

  it('scores an unmarked written answer zero once marking is over', () => {
    const m = buildResultsModel({ questions: [written('B', 2)], writtenAnswers: { 0: 'x' }, title: 'x', subject: 's' })
    expect(m.questions[0]).toMatchObject({ status: 'wrong', ungraded: true, earned: 0, marks: 2 })
  })

  it('keeps the saved score and grade over the marks worked out here', () => {
    const m = buildResultsModel({ questions: [mcq('A')], mcqAnswers: { 0: 0 }, title: 'x', subject: 's', percent: 72.4, grade: 'B+' })
    expect(m.percent).toBe(72)
    expect(m.grade).toBe('B+')
  })

  it('calls a topic at 75% shaky, not a gap, and still offers it to mend', () => {
    const qs = [mcq('A'), mcq('A'), mcq('A'), mcq('A')]
    const m = buildResultsModel({ questions: qs, mcqAnswers: { 0: 1, 1: 1, 2: 1, 3: 0 }, title: 'x', subject: 's' })
    expect(m.gaps).toEqual([])
    expect(m.tiles[0].band).toBe('shaky')
    expect(m.toMend.map((t) => t.label)).toEqual(['A'])
    expect(kanaLine(m)).toBe('Your only lost marks were on A.')
    expect(m.gapMapHref).toBe('/studylab/gap-map?subject=s&focus=A')
  })

  it('has nothing to mend when every topic is solid', () => {
    const qs = [mcq('A'), mcq('B')]
    const m = buildResultsModel({ questions: qs, mcqAnswers: { 0: 1, 1: 1 }, title: 'x', subject: 's' })
    expect(m.toMend).toEqual([])
    expect(m.counts).toEqual({ solid: 2, shaky: 0, gap: 0 })
    expect(kanaLine(m)).toMatch(/^Full marks/)
    expect(m.gapMapHref).toBe('/studylab/gap-map?subject=s')
  })

  it('carries the chapter and section a topic was tagged with', () => {
    const m = buildResultsModel({ questions: [{ ...mcq('A'), topic_id: 6, subtopic_id: 41 }, mcq('A')], mcqAnswers: { 0: 0, 1: 1 }, title: 'x', subject: 's' })
    expect(m.tiles[0]).toMatchObject({ topicId: 6, subtopicId: 41 })
  })

  it('keeps a topic still being marked out of the bands', () => {
    const m = buildResultsModel({ questions: [mcq('A'), written('B', 2)], mcqAnswers: { 0: 1 }, writtenAnswers: { 1: 'x' }, title: 'x', subject: 's', grading: true })
    expect(m.tiles.find((t) => t.label === 'B')!.band).toBe('pending')
    expect(m.toMend).toEqual([])
  })

  it('labels exam parts the way the paper did', () => {
    const qs: ReviewQuestion[] = [
      { ...mcq('A'), exam_question_id: 'q1', part: 'a' },
      { ...mcq('A'), exam_question_id: 'q1', part: 'b' },
      { ...mcq('B') },
    ]
    const m = buildResultsModel({ questions: qs, mcqAnswers: {}, title: 'x', subject: 's' })
    expect(m.questions.map((r) => r.label)).toEqual(['1a', '1b', '2'])
  })
})

describe('grade boundaries', () => {
  it('matches the app’s thresholds', () => {
    expect([95, 90, 85, 80, 75, 70, 65, 60, 55, 50, 49, 0].map(gradeOf)).toEqual(['A+', 'A+', 'A', 'A', 'B+', 'B+', 'B', 'B', 'C', 'C', 'D', 'D'])
  })
})

describe('parseFeedbackCards', () => {
  const text = [
    '**What you did well**',
    '✅ You named the chloroplast in question 1.',
    '✅ Your reactivity order was right.',
    '',
    '**Areas to improve**',
    '⚠️ Speed: you added instead of dividing in Q5.',
    '',
    '**How to improve**',
    '💡 Write the formula first.',
  ].join('\n')

  it('splits the three sections into the three cards', () => {
    expect(parseFeedbackCards(text)).toEqual({
      well: ['You named the chloroplast in question 1.', 'Your reactivity order was right.'],
      wrong: ['Speed: you added instead of dividing in Q5.'],
      improve: ['Write the formula first.'],
      intro: [],
    })
  })

  it('lets a bullet’s emoji win over its heading', () => {
    expect(parseFeedbackCards('**Overview**\n💡 Try again').improve).toEqual(['Try again'])
  })

  it('keeps feedback with no headings as plain lines', () => {
    expect(parseFeedbackCards('Great effort! Review the explanations.')).toEqual({ well: [], wrong: [], improve: [], intro: ['Great effort! Review the explanations.'] })
  })
})

describe('modelFromSavedResult', () => {
  const data = {
    id: 'r1',
    assessment_id: 'a1',
    score: 54,
    grade: 'C',
    feedback: { text: '**What you did well**\n✅ Good.' },
    created_at: '2026-11-09T10:00:00Z',
    answers: { mcq: { '0': 1, '4': 2, '5': 1 }, longform: cWritten, interactive: {} },
    longform_grades: cGrades,
    questions_data: paper,
    assessments: { subject: 'Science', difficulty: 'medium', questions_data: null },
  }

  it('builds the same model as the paper it stored', () => {
    const m = modelFromSavedResult(data)
    expect(m.earnedMarks).toBe(7)
    expect(m.totalMarks).toBe(13)
    expect(m.grade).toBe('C')
    expect(m.title).toBe('Science')
    expect(m.meta).toEqual(['Medium', '9 questions', '13 marks', '9 Nov 2026'])
    expect(m.feedback.well).toEqual(['Good.'])
    expect(m.resultId).toBe('r1')
    expect(m.assessmentId).toBe('a1')
  })

  it('reads older attempts that stored multiple choice answers flat', () => {
    const m = modelFromSavedResult({ ...data, answers: { '0': 1, '4': 2, '5': 1 } })
    expect(m.byKind.mcq).toEqual({ earned: 2, total: 3 })
  })

  it('falls back to the assessment’s questions and names an assignment', () => {
    const m = modelFromSavedResult({ ...data, questions_data: null, assessments: { subject: 'Science', questions_data: paper }, assignment_title: 'Week 3 homework' })
    expect(m.questions).toHaveLength(9)
    expect(m.title).toBe('Week 3 homework')
    expect(m.meta[0]).toBe('Science')
  })

  it('says so when no feedback was stored', () => {
    expect(modelFromSavedResult({ ...data, feedback: null }).feedbackText).toBe('No feedback available.')
  })
})

describe('modelFromQuizAttempt', () => {
  const attempt = {
    assessment: { assessment_id: 'a9', subject: 'Science', topics: ['Cells', 'Forces', 'Enzymes', 'Light', 'Sound'], questions: paper },
    answers: cAnswers,
    longFormAnswers: cWritten,
    longFormGrades: cGrades,
    interactiveAnswers: {},
    interactiveGrades: {},
    score: 54,
    grade: 'C',
    feedback: '',
    feedbackLoading: true,
    grading: false,
    completedAt: '2026-11-28T09:00:00Z',
  }

  it('renders straight from the quiz page’s state, before any saved id', () => {
    const m = modelFromQuizAttempt(attempt)
    expect(m.resultId).toBeNull()
    expect(m.assessmentId).toBe('a9')
    expect(m.earnedMarks).toBe(7)
    expect(m.percent).toBe(54)
    expect(m.feedbackLoading).toBe(true)
    expect(m.meta[0]).toBe('Cells, Forces, Enzymes and 2 more')
  })

  it('waits on the score while written answers are marked', () => {
    const m = modelFromQuizAttempt({ ...attempt, score: null, grade: '', grading: true, longFormGrades: { 1: grade(1, 1) } })
    expect(m.pending).toBe(true)
    expect(m.percent).toBeNull()
    expect(m.questions.filter((r) => r.status === 'pending').map((r) => r.label)).toEqual(['3', '4', '7', '8', '9'])
  })
})

describe('small helpers', () => {
  it('topicsLine keeps a handful then counts', () => {
    expect(topicsLine(['a', 'b'])).toBe('a, b')
    expect(topicsLine([])).toBe('')
  })
  it('gapMapHref leaves out what it does not know', () => {
    expect(gapMapHref('')).toBe('/studylab/gap-map')
  })
})
