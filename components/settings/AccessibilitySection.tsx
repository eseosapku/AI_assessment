'use client'

import { useEffect, useState } from 'react'
import { applyPreferences, DEFAULT_PREFERENCES, readPreferences, writePreferences, type A11yPreferences } from '@/lib/a11y-preferences'
import { Section, SwitchRow, useFlash } from './parts'

const TOGGLES: { key: keyof A11yPreferences; label: string; help: string }[] = [
  { key: 'largeText', label: 'Larger text', help: 'Makes everything bigger, not just this page.' },
  { key: 'highContrast', label: 'Higher contrast', help: 'Stronger text and borders. Helps in bright sunlight.' },
  { key: 'reducedMotion', label: 'Reduce motion', help: 'Turns off animations and sliding transitions.' },
]

/** Accessibility: kept on this device and applied to the whole app the moment it is tapped. */
export default function AccessibilitySection() {
  const flash = useFlash()
  const [prefs, setPrefs] = useState<A11yPreferences>(DEFAULT_PREFERENCES)
  useEffect(() => { setPrefs(readPreferences()) }, [])
  const flip = (key: keyof A11yPreferences) => {
    const next = { ...prefs, [key]: !prefs[key] }
    setPrefs(next)
    writePreferences(next)
    applyPreferences(next)
    flash.show()
  }
  return (
    <Section k="access" sub="Saved on this device, so you can set it differently on your phone." flash={flash}>
      {TOGGLES.map(({ key, label, help }) => (
        <SwitchRow key={key} label={label} help={help} on={prefs[key]} onToggle={() => flip(key)} />
      ))}
    </Section>
  )
}
