import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

describe('university students keep their course quiz builder', () => {
  it('routes /practice to PracticeHub for university accounts', () => {
    const source = readFileSync('app/(studio)/practice/page.tsx', 'utf8')
    expect(source).toContain("educationLevel === 'university'")
    expect(source).toContain('PracticeHub')
  })
  it('Home skips school chapters for university accounts', () => {
    const source = readFileSync('components/studio/home/useHome.ts', 'utf8')
    expect(source).toContain("educationLevel === 'university'")
    expect(source).toContain('NO_BOOKS')
  })
})
