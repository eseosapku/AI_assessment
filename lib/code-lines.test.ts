import { describe, expect, it } from 'vitest'
import { splitCode } from './code-lines'

describe('code inside question text', () => {
  it('is split out of the stem around it', () => {
    const stem = 'Study this pseudocode, in which the parameter is passed by value.\n\nPROCEDURE Double(X : INTEGER)\n    X ← X * 2\nENDPROCEDURE\n\nA ← 5\nCALL Double(A)\nOUTPUT A\n\nWhat value is output?'
    expect(splitCode(stem)).toEqual([
      { kind: 'text', text: 'Study this pseudocode, in which the parameter is passed by value.' },
      { kind: 'code', text: 'PROCEDURE Double(X : INTEGER)\n    X ← X * 2\nENDPROCEDURE\n\nA ← 5\nCALL Double(A)\nOUTPUT A' },
      { kind: 'text', text: 'What value is output?' },
    ])
  })

  it('makes a whole option when the option is a program', () => {
    const option = 'REPEAT\n  CALL READ_RECORD()\n  IF RecordValid THEN\n    CALL STORE_RECORD()\n  ELSE\n    CALL LOG_ERROR()\n  ENDIF\nUNTIL NoRecordsRemain'
    expect(splitCode(option)).toEqual([{ kind: 'code', text: option }])
  })

  it('finds Python too', () => {
    expect(splitCode('What is printed?\nfor i in range(3):\n    print(i)')).toEqual([
      { kind: 'text', text: 'What is printed?' },
      { kind: 'code', text: 'for i in range(3):\n    print(i)' },
    ])
  })

  it('leaves prose alone, even on several lines', () => {
    const roman = 'Which statements are true?\nI. Light reflects off a mirror.\nII. White light disperses in a prism.'
    expect(splitCode(roman)).toEqual([{ kind: 'text', text: roman }])
    expect(splitCode('One line with no code in it.')).toEqual([{ kind: 'text', text: 'One line with no code in it.' }])
  })

  it('leaves a bulleted list alone, even an indented one', () => {
    const list = 'The OS does three jobs:\n  - manages memory\n  - schedules processes\n  - handles files'
    expect(splitCode(list)).toEqual([{ kind: 'text', text: list }])
    const numbered = 'Steps:\n  1. Read the record\n  2. Check it'
    expect(splitCode(numbered)).toEqual([{ kind: 'text', text: numbered }])
  })

  it('needs two lines of code before it draws a code block', () => {
    const stem = 'Consider this line.\nOUTPUT A\nWhat is shown?'
    expect(splitCode(stem)).toEqual([{ kind: 'text', text: stem }])
  })
})
