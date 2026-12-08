'use client'

import { useState } from 'react'
import { useAuth } from '@/components/AuthProvider'
import { passwordCheck } from './model'
import { Done, PasswordField, SaveFoot, Section, useFlash } from './parts'

const EMPTY = { cur: '', nw: '', cf: '' }

/** Password: the current one, then a new one twice. It has its own button, in the foot, which never moves. */
export default function PasswordSection() {
  const { updateProfile } = useAuth()
  const flash = useFlash()
  const [pw, setPw] = useState(EMPTY)
  const [state, setState] = useState<{ busy: boolean; error: string; done: boolean }>({ busy: false, error: '', done: false })
  const check = passwordCheck(pw)
  const set = (k: keyof typeof EMPTY) => (v: string) => {
    setPw((p) => ({ ...p, [k]: v }))
    if (state.error || state.done) setState({ busy: false, error: '', done: false })
  }
  const save = async () => {
    if (!check.ready || state.busy) return
    setState({ busy: true, error: '', done: false })
    try {
      await updateProfile({ currentPassword: pw.cur, newPassword: pw.nw, confirmPassword: pw.cf })
      setPw(EMPTY)
      setState({ busy: false, error: '', done: true })
      flash.show()
    } catch (err) {
      setState({ busy: false, error: (err as Error)?.message || 'Couldn’t change your password. Try again.', done: false })
    }
  }
  return (
    <Section k="password" sub="At least 6 characters." flash={flash}>
      <div className="st-pws">
        <PasswordField id="st-pw-cur" label="Current password" value={pw.cur} onChange={set('cur')} autoComplete="current-password" onEnter={save} />
        <PasswordField id="st-pw-new" label="New password" value={pw.nw} onChange={set('nw')} autoComplete="new-password" onEnter={save} />
        <PasswordField id="st-pw-again" label="New password again" value={pw.cf} onChange={set('cf')} autoComplete="new-password" onEnter={save} />
      </div>
      <SaveFoot
        label="Change password"
        ready={check.ready}
        busy={state.busy}
        onSave={save}
        bad={!!state.error}
        status={state.error || (state.done ? <Done>Password changed</Done> : check.hint)}
      />
    </Section>
  )
}
