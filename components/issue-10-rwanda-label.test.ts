import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// The country select now lives in the fields signup and complete-profile share.
describe('issue-10-rwanda-label', () => {
  it('uses readable country names in the native signup select', () => {
    const source = readFileSync(join(process.cwd(), 'components/auth/StudyFields.tsx'), 'utf8')
    expect(source).toContain('{c.name}</option>')
    expect(source).not.toContain('{c.flag} {c.name}</option>')
    for (const form of ['SignupForm.tsx', 'CompleteProfileForm.tsx']) {
      expect(readFileSync(join(process.cwd(), 'components', form), 'utf8')).toContain('<StudyFields')
    }
  })
})
