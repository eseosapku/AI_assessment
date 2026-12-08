import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

// Issue 17 was the profile panel and the notifications list open at once. The student shell has no
// profile panel since 2026-12-08 (owner: the account opens Settings), so the two can't overlap there.
// What still matters: the account is a plain link to Settings, and the bell's list closes when it should.
describe('issue-17-exclusive-account-menus', () => {
  const shell = readFileSync('components/studio/AppShell.tsx', 'utf8')
  const account = readFileSync('components/studio/Account.tsx', 'utf8')
  const bell = readFileSync('components/studio/NotificationBell.tsx', 'utf8')

  it('has no profile panel in the student shell: the avatar opens Settings', () => {
    expect(shell).not.toContain('ProfileSidebar')
    expect(account).toContain('href="/settings"')
  })

  it('closes the notifications list on request, on a click outside it, and on a page change', () => {
    expect(bell).toContain('CLOSE_NOTIFICATIONS_EVENT')
    expect(bell).toContain('className="fixed inset-0 z-[60]" onClick={() => setOpen(false)}')
    expect(bell).toContain('useEffect(() => setOpen(false), [pathname])')
  })
})
