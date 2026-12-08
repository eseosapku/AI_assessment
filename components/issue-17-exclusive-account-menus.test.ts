import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

// Issue 17 was the profile panel and the notifications list open at once. Since 2026-12-08 the student
// shell has no profile panel (owner: the account opens Settings), so the two can never overlap there.
describe('issue-17-exclusive-account-menus', () => {
  it('has no profile panel in the student shell: the avatar links to Settings', () => {
    expect(readFileSync('components/studio/AppShell.tsx', 'utf8')).not.toContain('ProfileSidebar')
    expect(readFileSync('components/studio/Account.tsx', 'utf8')).toContain('href="/settings"')
  })
})
