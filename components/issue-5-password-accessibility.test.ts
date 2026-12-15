import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Every password field on the sign-in pages is the shared PasswordInput, so the
// reveal control is named and sized once, in components/auth.
const read = (file: string) => readFileSync(join(process.cwd(), file), 'utf8')

describe('issue-5-password-accessibility', () => {
  it.each(['LoginForm.tsx', 'SignupForm.tsx', 'ResetPasswordForm.tsx'])('%s uses the shared password field', (file) => {
    const source = read(`components/${file}`)
    expect(source).toContain('<PasswordInput')
    expect(source).not.toMatch(/type=\{?['"]password['"]/)
  })

  it('names the reveal control and gives it a 44px target', () => {
    expect(read('components/auth/parts.tsx')).toContain("'Show password'")
    const show = read('components/auth/auth.module.css').match(/\.show \{[^}]*\}/)?.[0] ?? ''
    expect(show).toMatch(/height: 44px/)
    expect(show).toMatch(/min-width: 44px/)
  })
})
