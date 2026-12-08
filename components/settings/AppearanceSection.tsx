'use client'

import { Moon, Sun } from 'lucide-react'
import { useTheme } from '@/components/ThemeProvider'
import { radioKeys, Row, Section, useFlash } from './parts'

/** Appearance: light or dark, saved on this device the moment it is tapped. */
export default function AppearanceSection() {
  const { theme, toggleTheme } = useTheme()
  const flash = useFlash()
  const pick = (t: 'light' | 'dark') => {
    if (t === theme) return
    toggleTheme()
    flash.show()
  }
  return (
    <Section k="appearance" flash={flash}>
      <Row label="Light or dark" help="Saved on this device.">
        <div className="st-seg" role="radiogroup" aria-label="Light or dark" onKeyDown={radioKeys}>
          <button type="button" role="radio" aria-checked={theme === 'light'} tabIndex={theme === 'light' ? 0 : -1} onClick={() => pick('light')}>
            <Sun aria-hidden="true" />
            Light
          </button>
          <button type="button" role="radio" aria-checked={theme === 'dark'} tabIndex={theme === 'dark' ? 0 : -1} onClick={() => pick('dark')}>
            <Moon aria-hidden="true" />
            Dark
          </button>
        </div>
      </Row>
    </Section>
  )
}
