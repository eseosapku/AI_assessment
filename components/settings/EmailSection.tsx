'use client'

import { useEffect, useState } from 'react'
import { useAuth } from '@/components/AuthProvider'
import { EMAIL_CHOICES, type EmailChoice } from '@/lib/mailer/choices'
import type { EmailPrefs } from '@/lib/mailer/rules'
import { Row, Section, SwitchRow, useFlash } from './parts'

/** Which emails arrive. Each switch saves as it is tapped and goes back if it didn't save. */
export default function EmailSection() {
  const { user } = useAuth()
  const flash = useFlash()
  const [prefs, setPrefs] = useState<EmailPrefs | null>(null)
  const [failed, setFailed] = useState(false)
  const id = user?.id
  const has = !!user?.email

  useEffect(() => {
    if (!id || !has) return
    let live = true
    fetch(`/api/user/emails?user_id=${encodeURIComponent(id)}`)
      .then(async (r) => (r.ok ? ((await r.json()).data as EmailPrefs) : Promise.reject()))
      .then((d) => { if (live) setPrefs(d) })
      .catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [id, has])

  const toggle = async (k: EmailChoice) => {
    if (!prefs || !id) return
    const to = !prefs[k]
    setPrefs({ ...prefs, [k]: to })
    try {
      const r = await fetch('/api/user/emails', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: id, prefs: { [k]: to } }) })
      if (!r.ok) throw new Error()
      flash.show()
    } catch {
      setPrefs((p) => p && { ...p, [k]: !to })
      flash.show('That didn’t save. Try again.', 4000)
    }
  }

  return (
    <Section k="emails" flash={flash}>
      {!has ? (
        <Row label="No email yet" help="Add your email under Profile to get reminders."><span /></Row>
      ) : failed ? (
        <Row label="Your email choices didn’t load" help="Reload the page to try again."><span /></Row>
      ) : (
        EMAIL_CHOICES.map((c) => <SwitchRow key={c.key} label={c.label} help={c.help} on={prefs?.[c.key] ?? true} onToggle={() => void toggle(c.key)} />)
      )}
    </Section>
  )
}
