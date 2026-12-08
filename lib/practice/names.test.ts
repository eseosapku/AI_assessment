import { describe, it, expect } from 'vitest'
import { tidyChapterName, tidyBookTitle, tidySubject } from './names'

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
    expect(tidyBookTitle('Core Math S4 SB', 'Core Math S4 SB')).toBe('Mathematics')
    expect(tidyBookTitle('English_S4_SB', 'English_S4_SB')).toBe('English')
  })
  it('keeps a clean name', () => {
    expect(tidyBookTitle('Biology', 'Biology')).toBe('Biology')
    expect(tidyBookTitle('Additional Mathematics', 'Mathematics')).toBe('Additional Mathematics')
    expect(tidyBookTitle('ICT', 'ICT')).toBe('ICT')
  })
})

describe('fix round 1', () => {
  it('keeps acronyms upper case in all-caps chapters', () => {
    expect(tidyChapterName('UNIT 5: DNA AND RNA')).toEqual({ number: 5, name: 'DNA and RNA' })
  })
  it.each([
    ['Core Math S4 SB', 'Mathematics'],
    ['English_S4_SB', 'English'],
    ['Entrepreneurship S4_SB', 'Entrepreneurship'],
    ['GENERAL EDU-GSCS-S4-SB', 'General Studies'],
    ['Taxation S4 SB Experimental Version', 'Taxation'],
    ['Entrep s4SB for ACC proofread(Final)1 experim\u2026', 'Entrepreneurship'],
  ])('tidySubject(%s)', (raw, want) => expect(tidySubject(raw)).toBe(want))
  it('leaves no stray hyphens in a title', () => {
    expect(tidyBookTitle('GENERAL EDU-GSCS-S4-SB', 'GENERAL EDU-GSCS-S4-SB')).toBe('General Studies')
  })
  it.each([
    ['Cambridge IGCSE\u2122 Chemistry Workbook with Digital Access', 'Chemistry Workbook'],
    ['Cambridge IGCSE\u00ae and O Level Additional Mathematics Coursebook (Sue Pemberton)', 'Additional Mathematics Coursebook \u00b7 Sue Pemberton'],
    ['IGCSE-Physics-Coursebook-by-David-Sang', 'Physics Coursebook \u00b7 David Sang'],
  ])('quiet title %s', (raw, want) => expect(tidyBookTitle(raw, 'x')).toBe(want))
})

describe('fix round 2', () => {
  it('uses exactly " \u00b7 " between kind and author', () => {
    expect(tidyBookTitle('IGCSE-Physics-Coursebook-by-David-Sang', 'x')).toBe('Physics Coursebook \u00b7 David Sang')
    expect(tidyBookTitle('IGCSE-Physics-Coursebook-by-David-Sang', 'x')).not.toContain('\ufffd')
  })
  it('lower-cases French function words in all-caps units', () => {
    expect(tidyChapterName('CONTEXTE 6 : LES DROITS ET LES DEVOIRS DE LA PERSONNE')).toEqual({ number: 6, name: 'Les droits et les devoirs de la personne' })
    expect(tidyChapterName("UNIT\u00c9 1: L'AMOUR DE SA PATRIE").name).toBe("L'amour de sa patrie")
  })
})
