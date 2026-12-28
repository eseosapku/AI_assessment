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
    ['GENERAL EDU-Chemistry-S1-SB', 'Chemistry'],
    ['GENERAL EDU-Chemistry-S2-SB (1)', 'Chemistry'],
    ['GENERAL EDU-History-S6-SB (1)', 'History'],
    ['GENERAL EDU-Literature in english-S5-SB', 'Literature'],
    ['General Edu-Kiswahili-S3-SB', 'Kiswahili'],
    ['Mathematcs for Accounting Option S4 SB', 'Mathematics'],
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

// Nigerian books are stored as "NERDC Senior Secondary 1 \u2014 Citizenship and Heritage Studies"
// (.superpowers/practice-v5/real-classes.json). The subject is what follows the dash.
describe('NERDC names', () => {
  it.each([
    ['NERDC Senior Secondary 1 \u2014 Citizenship and Heritage Studies', 'Citizenship and Heritage Studies'],
    ['NERDC Senior Secondary 1 \u2014 Christian Religious Studies', 'Christian Religious Studies'],
    ['NERDC Senior Secondary 1 \u2014 Trade: Solar PV Installation and Maintenance', 'Trade: Solar PV Installation and Maintenance'],
    ['NERDC Senior Secondary 1 \u2014 Physics', 'Physics'],
    ['NERDC Senior Secondary 1 \u2014 Further Mathematics', 'Further Mathematics'],
    ['NERDC Senior Secondary 1 \u2014 General Mathematics', 'Mathematics'],
    ['NERDC Senior Secondary 1 \u2014 Technical Drawing', 'Technical Drawing'],
    ['NERDC Junior Secondary 2 \u2014 Social and Citizenship Studies', 'Social and Citizenship Studies'],
    ['NERDC Junior Secondary 3 \u2014 Trade: Computer Hardware and GSM Repairs', 'Trade: Computer Hardware and GSM Repairs'],
    ['NERDC Primary 4 \u2014 Basic Science and Technology', 'Basic Science and Technology'],
    ['NERDC Primary 1 \u2014 Basic Science', 'Basic Science'],
    ['NERDC Primary 6 \u2014 Pre-vocational Studies', 'Pre-vocational Studies'],
  ])('keeps the whole subject after the dash: %s', (raw, want) => expect(tidySubject(raw)).toBe(want))

  it.each([
    ['NERDC Senior Secondary 1 \u2014 Citizenship and He', 'Citizenship and Heritage Studies'],
    ['NERDC Senior Secondary 1 \u2014 Citizenship and He\u2026', 'Citizenship and Heritage Studies'],
    ['NERDC Senior Secondary 1 \u2014 Christian Religiou', 'Christian Religious Studies'],
    ['NERDC Senior Secondary 1 \u2014 Trade: Solar PV In', 'Trade: Solar PV Installation and Maintenance'],
    ['NERDC Primary 1 \u2014 Basic Sci', 'Basic Science'],
  ])('mends a name cut off in the source: %s', (raw, want) => expect(tidySubject(raw)).toBe(want))

  it('drops a dangling fragment it cannot mend', () => {
    expect(tidySubject('NERDC Senior Secondary 2 \u2014 Peace and Co')).toBe('Peace')
  })

  it('titles the book by its subject too', () => {
    const raw = 'NERDC Senior Secondary 1 \u2014 Citizenship and Heritage Studies'
    expect(tidyBookTitle(raw, tidySubject(raw))).toBe('Citizenship and Heritage Studies')
  })
})
