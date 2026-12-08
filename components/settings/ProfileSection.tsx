'use client'

import { useEffect, useRef, useState } from 'react'
import { Camera } from 'lucide-react'
import { useAuth } from '@/components/AuthProvider'
import Avatar, { useAvatar } from '@/components/studio/Avatar'
import { DEFAULT_AVATAR, fileToAvatarDataUrl, removeAvatar, saveAvatar } from '@/lib/studio/avatar'
import { emailMode, isEmail } from './model'
import { Done, PasswordField, Row, SaveFoot, Section, useFlash } from './parts'

/**
 * Profile: the photo (saved to the account at once), the name (its own Save),
 * the email (read-only; added with the current password when there is none;
 * Google's to manage for Google accounts) and the student ID (read-only).
 */
export default function ProfileSection() {
  const { user, updateProfile } = useAuth()
  const flash = useFlash()

  // ── the photo ──
  const src = useAvatar(user?.id)
  const custom = src !== DEFAULT_AVATAR
  const [photo, setPhoto] = useState<{ busy: boolean; error: string }>({ busy: false, error: '' })
  const pickRef = useRef<HTMLInputElement>(null)
  const pickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    // Not disabled while saving (that would drop the focus): a second pick waits for the first.
    if (!file || !user || photo.busy) return
    if (file.size > 8 * 1024 * 1024) return setPhoto({ busy: false, error: 'Please pick an image under 8 MB.' })
    setPhoto({ busy: true, error: '' })
    try {
      // Saved to the account, so the photo follows the student to any device.
      await saveAvatar(user.id, await fileToAvatarDataUrl(file))
      setPhoto({ busy: false, error: '' })
      flash.show()
    } catch (err) {
      setPhoto({ busy: false, error: (err as Error)?.message || 'Couldn’t use that image.' })
    }
  }
  const dropPhoto = async () => {
    if (!user || photo.busy) return
    setPhoto({ busy: true, error: '' })
    try {
      await removeAvatar(user.id)
      setPhoto({ busy: false, error: '' })
      // "Remove" goes with the photo: the focus moves to the upload control, not off the page.
      pickRef.current?.focus({ preventScroll: true })
      flash.show()
    } catch (err) {
      setPhoto({ busy: false, error: (err as Error)?.message || 'Couldn’t remove your photo.' })
    }
  }

  // ── the name ──
  const savedName = user?.name ?? ''
  const [name, setName] = useState(savedName)
  useEffect(() => { setName(savedName) }, [savedName])
  const [naming, setNaming] = useState<{ busy: boolean; error: string }>({ busy: false, error: '' })
  const dirty = name.trim() !== savedName
  const saveName = async () => {
    const n = name.trim()
    if (!n) return setNaming({ busy: false, error: 'Your name can’t be empty.' })
    if (n === savedName || naming.busy) return
    setNaming({ busy: true, error: '' })
    try {
      await updateProfile({ name: n })
      setNaming({ busy: false, error: '' })
      flash.show()
    } catch (err) {
      setNaming({ busy: false, error: (err as Error)?.message || 'Couldn’t save your name. Try again.' })
    }
  }

  if (!user) return null
  const mode = emailMode(user)

  return (
    <Section k="profile" flash={flash} card={false}>
      <div className="st-card">
        <Row
          label="Your photo"
          help={photo.error ? <span className="st-bad-t" role="alert">{photo.error}</span> : custom ? 'Saved to your account. It follows you to any device.' : 'Add a photo, or keep the friendly default.'}
        >
          <span className="st-photo">
            <Avatar userId={user.id} name={user.name} size={56} className="st-av" />
            <label className="st-btn st-btn-s" data-busy={photo.busy || undefined}>
              <Camera aria-hidden="true" />
              {photo.busy ? 'Saving…' : custom ? 'Change' : 'Upload photo'}
              <input ref={pickRef} type="file" accept="image/*" className="sr-only" aria-busy={photo.busy || undefined} onChange={pickPhoto} />
            </label>
            {custom && (
              <button type="button" className="st-lnk" aria-disabled={photo.busy || undefined} onClick={dropPhoto}>
                Remove
              </button>
            )}
          </span>
        </Row>
        <Row label="Name" htmlFor="st-name">
          <input
            id="st-name"
            className="st-in"
            value={name}
            autoComplete="name"
            onChange={(e) => {
              setName(e.target.value)
              if (naming.error) setNaming({ busy: false, error: '' })
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void saveName()
              }
            }}
          />
        </Row>
        {mode === 'show' && (
          <Row label="Email" help={user.studentId ? 'For receipts. Your student ID also signs you in.' : 'For receipts, and it signs you in.'}>
            <span className="st-ro">{user.email}</span>
          </Row>
        )}
        {mode === 'google' && (
          <Row label="Email" help="You signed in with Google, so your email is managed by Google.">
            {user.email ? <span className="st-ro">{user.email}</span> : null}
          </Row>
        )}
        {user.studentId && (
          <Row label="Student ID" help={'Your school set this. It can’t be changed here.'}>
            <span className="st-ro st-mono">{user.studentId}</span>
          </Row>
        )}
        <SaveFoot
          label="Save"
          ready={dirty && !!name.trim()}
          busy={naming.busy}
          onSave={saveName}
          bad={!!naming.error}
          status={naming.error || (naming.busy ? 'Saving your name…' : dirty ? 'You changed your name.' : <Done>Saved</Done>)}
        />
      </div>
      {mode === 'add' && <AddEmail onSaved={() => flash.show()} />}
    </Section>
  )
}

/**
 * No email yet: add one with the current password (the server asks for it, so nobody who only knows
 * a student ID can put their own email on the account). It has its own Save.
 */
function AddEmail({ onSaved }: { onSaved: () => void }) {
  const { updateProfile } = useAuth()
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [state, setState] = useState<{ busy: boolean; error: string }>({ busy: false, error: '' })
  const ok = isEmail(email)
  const ready = ok && !!pw
  const save = async () => {
    if (!ready || state.busy) return
    setState({ busy: true, error: '' })
    try {
      // The email is new (there was none), so the current password goes with it.
      await updateProfile({ email: email.trim().toLowerCase(), currentPassword: pw })
      setPw('')
      setState({ busy: false, error: '' })
      onSaved()
    } catch (err) {
      setState({ busy: false, error: (err as Error)?.message || 'Couldn’t add your email. Try again.' })
    }
  }
  const edit = (f: (v: string) => void) => (v: string) => {
    f(v)
    if (state.error) setState({ busy: false, error: '' })
  }
  return (
    <div className="st-card">
      <div className="st-row">
        <div className="st-l">
          <b>Add an email</b>
          <small>We use it for receipts and password resets. Enter your current password to add it.</small>
        </div>
      </div>
      <div className="st-pws st-two">
        <div className="st-pw">
          <label htmlFor="st-add-email">Email</label>
          <input
            id="st-add-email"
            className="st-in"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(e) => edit(setEmail)(e.target.value)}
          />
        </div>
        <PasswordField id="st-add-email-pw" label="Current password" value={pw} onChange={edit(setPw)} autoComplete="current-password" onEnter={save} />
      </div>
      <SaveFoot
        label="Add email"
        ready={ready}
        busy={state.busy}
        onSave={save}
        bad={!!state.error}
        status={state.error || (email && !ok ? 'That doesn’t look like an email yet.' : ready ? 'Ready to add.' : '')}
      />
    </div>
  )
}
