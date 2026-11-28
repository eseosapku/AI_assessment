import { describe, it, expect } from 'vitest'
import {
  blankSentence,
  questionMarks,
  marksLabel,
  sharedFigureLine,
  numberState,
  numberLabel,
  sitKicker,
  wordCount,
} from './quiz-sit'
import { joinCalcAnswer, splitCalcAnswer } from './calc-answer'

describe('blankSentence', () => {
  it('says nothing when nothing is blank', () => {
    expect(blankSentence([])).toBe('')
  })
  it('names one, two and a few blanks', () => {
    expect(blankSentence([4])).toBe('Question 4 is still blank.')
    expect(blankSentence([4, 7])).toBe('Questions 4 and 7 are still blank.')
    expect(blankSentence([1, 2, 3])).toBe('Questions 1, 2 and 3 are still blank.')
  })
  it('counts rather than lists past six', () => {
    expect(blankSentence([1, 2, 3, 4, 5, 6, 7])).toBe('7 questions are still blank.')
    expect(blankSentence([1, 2, 3, 4, 5, 6])).toBe('Questions 1, 2, 3, 4, 5 and 6 are still blank.')
  })
})

describe('questionMarks', () => {
  it('reads marks, and counts a multiple-choice question as one', () => {
    expect(questionMarks({ marks: 3 })).toBe(3)
    expect(questionMarks({})).toBe(1)
    expect(questionMarks({ marks: 0 })).toBe(1)
    expect(questionMarks({ marks: 'x' })).toBe(1)
    expect(questionMarks(null)).toBe(1)
  })
  it('labels', () => {
    expect(marksLabel(1)).toBe('1 mark')
    expect(marksLabel(2)).toBe('2 marks')
  })
})

describe('sharedFigureLine', () => {
  // Question 2 has parts a and b, so positions 1 and 2 are both question 2.
  const groups = [
    { start: 0, end: 1, number: 1 },
    { start: 1, end: 3, number: 2 },
    { start: 3, end: 4, number: 3 },
    { start: 4, end: 5, number: 4 },
  ]
  it('numbers whole questions, not positions', () => {
    expect(sharedFigureLine({ startIndex: 1, endIndex: 3 }, groups)).toBe('Questions 2 and 3 use this figure.')
    expect(sharedFigureLine({ startIndex: 0, endIndex: 4 }, groups)).toBe('Questions 1 to 4 use this figure.')
  })
  it('stays quiet when the figure belongs to one numbered question', () => {
    expect(sharedFigureLine({ startIndex: 1, endIndex: 2 }, groups)).toBeNull()
    expect(sharedFigureLine(undefined, groups)).toBeNull()
    expect(sharedFigureLine({ startIndex: 9, endIndex: 12 }, groups)).toBeNull()
  })
})

describe('numberState', () => {
  const base = { currentGroup: 2, answered: new Set([0, 2]), visited: new Set([0, 1, 2]), flagged: false }
  it('keeps answered and current apart, so both can show', () => {
    expect(numberState(2, base)).toEqual({ current: true, answered: true, seen: false, flagged: false })
  })
  it('marks seen-and-blank, but not never-reached', () => {
    expect(numberState(1, base).seen).toBe(true)
    expect(numberState(3, base).seen).toBe(false)
    expect(numberState(0, base).seen).toBe(false)
  })
  it('speaks the state', () => {
    expect(numberLabel(2, numberState(1, { ...base, flagged: true }))).toBe('Question 2, not answered, flagged')
    expect(numberLabel(3, numberState(2, base))).toBe('Question 3, answered')
  })
})

describe('sitKicker', () => {
  const none = { assignment: false, retake: false, examStyle: false }
  it('names the kind of sitting', () => {
    expect(sitKicker(none)).toBe('Practice quiz')
    expect(sitKicker({ ...none, assignment: true, retake: true })).toBe('Class assignment')
    expect(sitKicker({ ...none, retake: true })).toBe('Retake')
    expect(sitKicker({ ...none, examStyle: true })).toBe('Exam-style paper')
    expect(sitKicker({ ...none, checkpoint: { mode: 'paper', component: 'Paper 1' } })).toBe('Checkpoint paper · Paper 1')
    expect(sitKicker({ ...none, checkpoint: { mode: 'practice', strand: 'Forces' } })).toBe('Checkpoint practice · Forces')
  })
})

describe('wordCount', () => {
  it('counts words', () => {
    expect(wordCount('  two words ')).toBe(2)
    expect(wordCount('')).toBe(0)
    expect(wordCount(undefined)).toBe(0)
  })
})

describe('calculation answers', () => {
  it('joins the working and the answer with the answer on its own last line', () => {
    expect(joinCalcAnswer('R = V ÷ I\n= 6.0 ÷ 0.40', '15')).toBe('R = V ÷ I\n= 6.0 ÷ 0.40\nAnswer: 15')
    expect(joinCalcAnswer('', '15')).toBe('Answer: 15')
    expect(joinCalcAnswer('working', '')).toBe('working')
  })
  it('never trims while the learner types', () => {
    expect(joinCalcAnswer('a ', '1 ')).toBe('a \nAnswer: 1 ')
    expect(joinCalcAnswer('a\n', '')).toBe('a\n')
  })
  it('makes a pasted newline in the answer a space', () => {
    expect(joinCalcAnswer('w', '1\n5')).toBe('w\nAnswer: 1 5')
  })
  it('splits back into the two boxes, exactly', () => {
    const cases: [string, string][] = [
      ['R = V ÷ I\n= 6.0 ÷ 0.40', '15'],
      ['', '15'],
      ['abc\n', 'x'],
      ['working only', ''],
      ['', ''],
      ['w', 'Answer: 5'],
    ]
    for (const [w, a] of cases) {
      expect(splitCalcAnswer(joinCalcAnswer(w, a))).toEqual({ working: w, answer: a })
    }
  })
  it('reads an old single-box answer as all working', () => {
    expect(splitCalcAnswer('3 + 8 = 11')).toEqual({ working: '3 + 8 = 11', answer: '' })
    expect(splitCalcAnswer(undefined)).toEqual({ working: '', answer: '' })
  })
})
