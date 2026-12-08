import { describe, expect, it } from 'vitest'
import {
  bookCount, classListCountry, classNote, curriculumCards, footState, gradeGroups, nearestWithBooks, sameClass, schoolYear,
  switchCurriculum, toCountryClasses, type CountryClass,
} from './classChoice'

// /api/classes rows as the live app returns them (names as stored: 'Grade1' has no space).
const rw = (id: number, name: string, books: [number, string, number][]) => ({ id, name, country: 'RW', textbooks: books.map(([bid, n, c]) => ({ id: bid, name: n, curriculum: c })) })
const RW_ROWS = [
  rw(3, 'Grade1', [[36, 'Cambridge Primary Computing Learners Book Stage 1 ', 1], [43, 'Cambridge Primary Mathematics Learner’s Book 1, 2nd Edition ', 1], [44, 'Cambridge Primary Mathematics Learner’s Book 1, 2nd Edition ', 1], [70, 'Mathematics P1', 0]]),
  rw(12, 'Grade 10', [[1, 'Biology', 1], [2, 'Chemistry', 1], [3, 'Biology S4', 0]]),
  rw(11, 'Grade 9', [[31, 'Cambridge lower secondary computing 9', 1], [35, 'Cambridge Lower Secondary Science 9', 1], [611, 'Cambridge Lower Secondary Mathematics Stage 9', 1], [612, 'Cambridge Lower Secondary English Stage 9', 1], [80, 'Physics S3', 0]]),
  rw(5, 'Grade 7', [[90, 'English S1', 0]]),
  rw(99, 'Teachers club', [[1, 'Biology', 1]]),
]
const NG_ROWS = ['JSS1', 'P1', 'SS1', 'P6', 'SS3', 'JSS3'].map((name, i) => ({ id: 20 + i, name, country: 'NG', textbooks: [{ id: 500 + i, name: `${name} Maths`, curriculum: 2 }] }))

describe('the class list', () => {
  const list = toCountryClasses(RW_ROWS)

  it('keeps school classes only, names tidied, in school order', () => {
    expect(list.map((k) => k.name)).toEqual(['Grade 1', 'Grade 7', 'Grade 9', 'Grade 10'])
    expect(toCountryClasses(null)).toEqual([])
    expect(toCountryClasses([{ id: 1 }])).toEqual([])
  })

  it('places every class in school order', () => {
    expect(schoolYear('Grade1')).toBe(1)
    expect(schoolYear('Grade 12')).toBe(12)
    expect(schoolYear('P6')).toBe(6)
    expect(schoolYear('JSS1')).toBe(7)
    expect(schoolYear('SS3')).toBe(12)
    expect(schoolYear('ss 2')).toBe(11)
    expect(schoolYear('Grade 13')).toBeNull()
    expect(schoolYear('JSS4')).toBeNull()
    expect(schoolYear('Teachers club')).toBeNull()
  })

  it('asks Nigeria for its own list, and every other country for the one with Cambridge in it', () => {
    expect(classListCountry('NG')).toBe('NG')
    expect(classListCountry('RW')).toBe('RW')
    expect(classListCountry('KE')).toBe('INT')
    expect(classListCountry(null)).toBe('RW')
  })

  it('counts a class’s books in one curriculum, a book listed twice once', () => {
    const g1 = list.find((k) => k.name === 'Grade 1') as CountryClass
    expect(bookCount(g1, 1)).toBe(2)
    expect(bookCount(g1, 0)).toBe(1)
    expect(bookCount(g1, 2)).toBe(0)
  })
})

describe('curricula', () => {
  it('offers the country’s curricula that have books, Cambridge first', () => {
    expect(curriculumCards('RW', toCountryClasses(RW_ROWS))).toEqual([
      { numeric: 1, name: 'Cambridge International', classes: 3 },
      { numeric: 0, name: 'Rwanda National Curriculum (REB)', classes: 4 },
    ])
  })

  it('leaves out a curriculum no class has books in, unless it is the one in use', () => {
    const ng = toCountryClasses(NG_ROWS)
    expect(curriculumCards('NG', ng).map((c) => c.numeric)).toEqual([2])
    expect(curriculumCards('NG', ng, [1]).map((c) => c.numeric)).toEqual([1, 2])
    expect(curriculumCards('KE', toCountryClasses(RW_ROWS)).map((c) => c.numeric)).toEqual([1])
  })
})

describe('grades', () => {
  it('groups Rwanda’s grades as Primary and Secondary, REB years under each', () => {
    const groups = gradeGroups('RW', toCountryClasses(RW_ROWS), 0)
    expect(groups.map((g) => g.head)).toEqual(['Primary', 'Secondary'])
    expect(groups[1].grades.map((g) => [g.short, g.sub, g.label, g.books, g.has])).toEqual([
      ['7', 'S1', 'Grade 7, S1', 1, true],
      ['9', 'S3', 'Grade 9, S3', 1, true],
      ['10', 'S4', 'Grade 10, S4', 1, true],
    ])
    expect(groups[0].grades[0]).toMatchObject({ className: 'Grade 1', short: '1', sub: 'P1' })
  })

  it('shows Cambridge grades without REB years, and a grade with no Cambridge books as off', () => {
    const sec = gradeGroups('RW', toCountryClasses(RW_ROWS), 1)[1].grades
    expect(sec.map((g) => [g.short, g.sub, g.label, g.books, g.has])).toEqual([
      ['7', null, 'Grade 7', 0, false],
      ['9', null, 'Grade 9', 4, true],
      ['10', null, 'Grade 10', 2, true],
    ])
  })

  it('groups Nigeria’s classes as Primary, Junior and Senior secondary, by name', () => {
    const groups = gradeGroups('NG', toCountryClasses(NG_ROWS), 2)
    expect(groups.map((g) => [g.head, g.grades.map((x) => x.short)])).toEqual([
      ['Primary', ['P1', 'P6']],
      ['Junior secondary', ['JSS1', 'JSS3']],
      ['Senior secondary', ['SS1', 'SS3']],
    ])
    expect(groups[2].grades[0]).toMatchObject({ className: 'SS1', label: 'SS1', sub: null, books: 1, has: true })
  })
})

describe('choosing', () => {
  const list = toCountryClasses(RW_ROWS)

  it('compares classes by tidied name and curriculum', () => {
    expect(sameClass({ className: 'Grade1', curriculum: 1 }, { className: 'grade 1', curriculum: 1 })).toBe(true)
    expect(sameClass({ className: 'Grade 1', curriculum: 1 }, { className: 'Grade 1', curriculum: 0 })).toBe(false)
  })

  it('keeps the grade when the new curriculum has it, else moves to the nearest grade that has books', () => {
    expect(switchCurriculum({ className: 'Grade 10', curriculum: 1 }, 0, list)).toEqual({ className: 'Grade 10', curriculum: 0 })
    expect(switchCurriculum({ className: 'Grade 7', curriculum: 0 }, 1, list)).toEqual({ className: 'Grade 9', curriculum: 1 })
    expect(nearestWithBooks(list, 'Grade 7', 2)).toBeNull()
    expect(switchCurriculum({ className: 'Grade 7', curriculum: 0 }, 2, list)).toEqual({ className: 'Grade 7', curriculum: 2 })
  })

  it('knows what the foot of the picker offers', () => {
    const mine = { className: 'Grade 10', curriculum: 1 }
    const reb = { className: 'Grade 10', curriculum: 0 }
    const g9 = { className: 'Grade 9', curriculum: 1 }
    // practice: your own class, a borrowed one, back to yours, or a new choice
    expect(footState('practice', mine, mine, mine, false)).toBe('mine')
    expect(footState('practice', reb, reb, mine, true)).toBe('borrowed')
    expect(footState('practice', mine, reb, mine, true)).toBe('back')
    expect(footState('practice', g9, reb, mine, true)).toBe('choose')
    expect(footState('practice', g9, mine, mine, false)).toBe('choose')
    // settings: only your saved class matters
    expect(footState('settings', mine, reb, mine, true)).toBe('mine')
    expect(footState('settings', g9, mine, mine, false)).toBe('choose')
  })
})

describe('the note after a change', () => {
  const text = (l: ReturnType<typeof classNote>) => l.map((p) => (typeof p === 'string' ? p : p.b)).join('')
  const saved = { className: 'Grade 10', curriculum: 1 }

  it('says what changed and what stays', () => {
    expect(text(classNote('borrow', { className: 'Grade 10', curriculum: 0 }, saved))).toBe('Grade 10 · REB (S4), just for this quiz. Your class is still Grade 10 · Cambridge IGCSE.')
    expect(text(classNote('mine', { className: 'Grade 9', curriculum: 1 }, saved))).toBe('Grade 9 · Cambridge Lower Secondary is your class now. Saved in Settings.')
    expect(text(classNote('back', saved, saved))).toBe('Back to your class, Grade 10 · Cambridge IGCSE.')
    expect(text(classNote('failed', saved, saved))).toBe('Couldn’t save your class. Try again.')
  })
})
