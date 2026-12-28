'use client'

import { useState } from 'react'
import { SquareMark } from '@/components/Brand'
import { EMAIL_CHOICES } from '@/lib/mailer/choices'
import type { EmailPrefs } from '@/lib/mailer/rules'
import '@/components/practice/practice.css'
import '@/components/plan/plan.css'
import '@/components/settings/settings.css'
import './email.css'
import { SwitchRow } from '@/components/settings/parts'

/** Turning emails on and off from an email. Every switch saves as it is tapped. */
export default function EmailChoices({ token, start }: { token: string | null; start: EmailPrefs | null }) {
  const [prefs, setPrefs] = useState(start)
  const [said, setSaid] = useState('')
  const logo = <span className="pl-logo"><SquareMark className="h-8 w-8" />StudySquare</span>

  if (!token || !prefs)
    return (
      <div className="pl pl-page">
        {logo}
        <main className="pl-card">
          <h1>This link isn’t complete</h1>
          <p className="pl-body">Open it again from the email, or change your emails in StudySquare under Settings.</p>
        </main>
      </div>
    )

  const save = async (change: Partial<EmailPrefs>) => {
    const before = prefs
    setPrefs({ ...prefs, ...change })
    try {
      const r = await fetch('/api/email/stop', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, prefs: change }) })
      const body = await r.json().catch(() => null)
      if (!r.ok) throw new Error(body?.error)
      setPrefs(body.data)
      setSaid('Saved')
    } catch (e) {
      setPrefs(before)
      setSaid((e as Error)?.message || 'That didn’t save. Try again.')
    }
  }
  const none = !prefs.reminders && !prefs.weekly && !prefs.news

  return (
    <div className="pl pl-page">
      {logo}
      <main className="pl-card">
        <h1>Which emails do you want?</h1>
        <p className="pl-body">If you have a subscription, we’ll still tell you before it ends.</p>
        <div className="st em-list">
          <div className="st-card">
            {EMAIL_CHOICES.map((c) => <SwitchRow key={c.key} label={c.label} help={c.help} on={prefs[c.key]} onToggle={() => void save({ [c.key]: !prefs[c.key] })} />)}
          </div>
        </div>
        <div className="em-foot">
          <button type="button" className="em-all" onClick={() => void save(none ? { reminders: true, weekly: true, news: true } : { reminders: false, weekly: false, news: false })}>
            {none ? 'Turn them all on' : 'Turn them all off'}
          </button>
          <span role="status" className="em-said">{said}</span>
        </div>
      </main>
    </div>
  )
}
