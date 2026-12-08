import { describe, it, expect } from 'vitest'
import { tidyChapterName, tidyBookTitle } from './names'

describe('tidyChapterName', () => {
  it('numbers and sentence-cases an all-caps unit', () => {
    expect(tidyChapterName('UNIT 1: INTRODUCTION TO BIODIVERSITY')).toEqual({ number: 1, name: 'Introduction to biodiversity' })
  })
  it('splits a chapter number off', () => {
    expect(tidyChapterName('Chapter 3: Stoichiometry')).toEqual({ number: 3, name: 'Stoichiometry' })
  })
  it('leaves an unnumbered name alone', () => {
    expect(tidyChapterName('Cells')).toEqual({ number: null, name: 'Cells' })
    expect(tidyChapterName('Biological molecules')).toEqual({ number: null, name: 'Biological molecules' })
  })
  it('keeps mixed-case names as written', () => {
    expect(tidyChapterName('Unit 4: Work, Energy and Power')).toEqual({ number: 4, name: 'Work, Energy and Power' })
  })
  it('strips stray control characters', () => {
    expect(tidyChapterName('Chapter 1: Hardware and software\x08')).toEqual({ number: 1, name: 'Hardware and software' })
  })
})

describe('tidyBookTitle', () => {
  it.each([
    ['Core Math S4 SB', 'Mathematics', 'Mathematics'],
    ['Entrep s4SB for ACC proofreading', 'Entrepreneurship', 'Entrepreneurship'],
    ['GENERAL EDU-GSCS-S4-SB', 'General studies', 'General studies'],
    ['English_S4_SB', 'English', 'English'],
    ['Taxation S4 SB Experimental Version', 'Taxation', 'Taxation'],
  ])('falls back to the subject for %s', (raw, subject, want) => expect(tidyBookTitle(raw, subject)).toBe(want))
  it('strips codes when the subject is a code too', () => {
    expect(tidyBookTitle('Core Math S4 SB', 'Core Math S4 SB')).toBe('Core Mathematics')
    expect(tidyBookTitle('English_S4_SB', 'English_S4_SB')).toBe('English')
  })
  it('keeps a clean name', () => {
    expect(tidyBookTitle('Biology', 'Biology')).toBe('Biology')
    expect(tidyBookTitle('Additional Mathematics', 'Mathematics')).toBe('Additional Mathematics')
    expect(tidyBookTitle('ICT', 'ICT')).toBe('ICT')
  })
})
