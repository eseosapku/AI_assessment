import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'

/**
 * The student Settings page's sections and the words that carry its rules, read from the source.
 * The order is the approved one: Profile, Class, Study, Appearance, Accessibility, Emails, Help,
 * Subscription, Password, Sign out.
 */
const read = (file: string) => readFileSync(file, 'utf8')
const DIR = 'components/settings'

const ORDER = ['Profile', 'Class', 'Study', 'Appearance', 'Accessibility', 'Emails', 'Help', 'Subscription', 'Password', 'Sign out']
const FILES = ['ProfileSection', 'ClassSection', 'StudySection', 'AppearanceSection', 'AccessibilitySection', 'EmailSection', 'HelpSection', 'SubscriptionSection', 'PasswordSection']

/** Where each needle first appears in the source, in the order given; -1 when missing. */
function positions(source: string, needles: string[]): number[] {
  return needles.map((n) => source.indexOf(n))
}

describe('student Settings: the sections, in order', () => {
  it('has a file for every section and for the page', () => {
    for (const f of [...FILES, 'StudentSettings']) expect(existsSync(`${DIR}/${f}.tsx`), `${f}.tsx`).toBe(true)
    expect(existsSync(`${DIR}/settings.css`)).toBe(true)
  })

  it('lists the section headings in the approved order, Sign out last', () => {
    const model = read(`${DIR}/model.ts`)
    const titles = ORDER.slice(0, -1).map((t) => `title: '${t}'`)
    const at = positions(model, [...titles, `SIGN_OUT = 'Sign out'`])
    expect(at.every((n) => n >= 0), `missing: ${ORDER.filter((_, i) => at[i] < 0).join(', ')}`).toBe(true)
    expect([...at].sort((a, b) => a - b)).toEqual(at)
  })

  it('renders the sections in that order', () => {
    const page = read(`${DIR}/StudentSettings.tsx`)
    const at = positions(page, [...FILES.map((f) => `<${f}`), '<SignOutSection'])
    expect(at.every((n) => n >= 0), `missing: ${[...FILES, 'SignOutSection'].filter((_, i) => at[i] < 0).join(', ')}`).toBe(true)
    expect([...at].sort((a, b) => a - b)).toEqual(at)
  })

  it('each section takes its heading from the list', () => {
    const keys: Record<string, string> = {
      ProfileSection: 'profile', ClassSection: 'class', StudySection: 'study', AppearanceSection: 'appearance',
      AccessibilitySection: 'access', EmailSection: 'emails', HelpSection: 'help', SubscriptionSection: 'plan', PasswordSection: 'password',
    }
    for (const f of FILES) expect(read(`${DIR}/${f}.tsx`), f).toContain(`<Section k="${keys[f]}"`)
  })
})

describe('student Settings: the words', () => {
  it('Kana says how saving works', () => {
    const page = read(`${DIR}/StudentSettings.tsx`)
    expect(page).toContain('Taps save straight away.')
    expect(page).toContain('Name and password')
    expect(page).toContain('have their own button.')
  })

  it('shows the email read-only, explains Google accounts, and asks for the password to add one', () => {
    const profile = read(`${DIR}/ProfileSection.tsx`)
    expect(profile).toContain('You signed in with Google, so your email is managed by Google.')
    expect(profile).toContain('Add an email')
    expect(profile).toContain('Current password')
    expect(profile).toContain('receipts and password resets')
    // The email itself is never an input unless there is none yet.
    expect(profile).not.toMatch(/value=\{user\.email/)
  })

  it('saves toggles at once with a quiet Saved, and the class through Make it my class with Undo', () => {
    const parts = read(`${DIR}/parts.tsx`)
    expect(parts).toContain('Saved')
    expect(parts).toContain('role="status"')
    const cls = read(`${DIR}/ClassSection.tsx`)
    expect(cls).toContain('mode="settings"')
    expect(cls).toContain('makeMine')
    expect(cls).toContain('<ClassNote')
    expect(cls).not.toContain('Just for this quiz')
  })

  it('chooses the country from a list that saves only on a choice, with an Undo back to the start', () => {
    const cls = read(`${DIR}/ClassSection.tsx`)
    expect(cls).not.toMatch(/<select[\s\S]{0,80}id="st-country"/)
    expect(cls).not.toMatch(/id="st-country"[\s\S]{0,200}onChange/)
    expect(cls).toContain('<CountryPicker')
    expect(cls.match(/chainUndo\(/g)?.length).toBeGreaterThanOrEqual(2)
    const pick = read(`${DIR}/CountryPicker.tsx`)
    expect(pick).toContain('role="listbox"')
    expect(pick).toContain('countryStep(')
    // The keys only move the focus; onChoose is called from choose() alone.
    expect(pick.match(/onChoose\(/g)?.length).toBe(1)
  })

  it('never shows the placeholder plan as Active: it waits for this student’s own', () => {
    const sub = read(`${DIR}/SubscriptionSection.tsx`)
    expect(sub).toContain('planLine(snapshot, !ready)')
    expect(read('components/SubscriptionProvider.tsx')).toMatch(/ready: !!user\?\.id && checkedFor === user\.id/)
  })

  it('moves the focus to the upload control after Remove', () => {
    expect(read(`${DIR}/ProfileSection.tsx`)).toMatch(/removeAvatar[\s\S]{0,300}pickRef\.current\?\.focus/)
  })

  it('keeps the fine print at AA, and darker under higher contrast', () => {
    const css = read(`${DIR}/settings.css`)
    expect(css).toContain('--st-faint: #5F6B76')
    expect(css).toMatch(/:root\[data-a11y-contrast='high'\] \.st \{[^}]*--st-faint[^}]*--st-deep[^}]*--st-bar/)
  })

  it('gives name and password their own Save in one fixed spot', () => {
    for (const f of ['ProfileSection', 'PasswordSection']) {
      const s = read(`${DIR}/${f}.tsx`)
      expect(s, f).toContain('<SaveFoot')
    }
    expect(read(`${DIR}/PasswordSection.tsx`)).toContain('Change password')
  })

  it('keeps the page in Plus Jakarta Sans tokens: no numbered palette classes, no text under 12px', () => {
    for (const f of [...FILES, 'StudentSettings', 'parts']) {
      const s = read(`${DIR}/${f}.tsx`)
      expect(s, f).not.toMatch(/\b(?:text|bg|border|ring)-(?:gray|slate|blue|red|green|emerald|amber|sky)-\d{2,3}\b/)
      expect(s, f).not.toMatch(/text-\[(?:[0-9]|1[01])(?:\.\d+)?px\]/)
    }
    expect(read(`${DIR}/settings.css`)).not.toMatch(/font-size:\s*(?:[0-9]|1[01])(?:\.\d+)?px/)
  })
})

describe('Settings routing and reach', () => {
  it('gives students the new page and teachers today’s form', () => {
    const page = read('app/(studio)/settings/page.tsx')
    expect(page).toContain('<StudentSettings')
    expect(page).toContain('<SettingsForm')
    expect(page.indexOf('isTeacher')).toBeLessThan(page.indexOf('<SettingsForm'))
  })
})

describe('teacher Settings: changing the email needs the current password', () => {
  const form = read('components/SettingsForm.tsx')
  it('shows a Current password field only when the email differs from the stored one', () => {
    expect(form).toMatch(/const emailChanged = /)
    expect(form).toContain('{emailChanged && (')
    expect(form).toContain('Current password')
  })
  it('sends currentPassword only with a changed email', () => {
    expect(form).toMatch(/emailChanged \? \{ currentPassword: emailPassword \} : \{\}/)
  })
  it('asks for it before sending, and shows what the server says', () => {
    expect(form).toContain('Enter your current password to change your email.')
    expect(form).toContain("setProfileError(error.message || 'Failed to update profile.')")
  })
})
