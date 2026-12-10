import { describe, expect, it } from 'vitest'
import { wrapInlineMath } from './latex-text'

describe('names from code', () => {
  it('stay as text, not maths with a subscript', () => {
    // Shipped as CHECK with a subscript R, then "ECORDS" in maths italics.
    const stem = 'A structure chart for CHECK_RECORDS shows a loop. READ_RECORD is called, then STORE_RECORD or LOG_ERROR.'
    expect(wrapInlineMath(stem)).toBe(stem)
    expect(wrapInlineMath('NUMBER_OF_ITEMS and total_count')).toBe('NUMBER_OF_ITEMS and total_count')
  })

  it('leave real subscripts and powers as maths', () => {
    expect(wrapInlineMath('the sides V_R and V_L')).toBe('the sides $V_R$ and $V_L$')
    expect(wrapInlineMath('water is H_2O and the area is x^2')).toBe('water is $H_2O$ and the area is $x^2$')
    expect(wrapInlineMath('find x_{n+1}')).toBe('find $x_{n+1}$')
  })
})
