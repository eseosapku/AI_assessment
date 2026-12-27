'use client'

import { useState } from 'react'
import { Check, Copy, Loader2, MessageCircle } from 'lucide-react'

/** Most students don't hold the money. This makes a page a parent can pay from, and sends it. */
export function ParentLink({ userId, firstName }: { userId: string; firstName: string }) {
  const [url, setUrl] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const make = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/pay-link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: userId }) })
      const json = await res.json().catch(() => null)
      if (!res.ok || !json?.path) throw new Error(json?.error)
      setUrl(new URL(json.path, window.location.origin).toString())
    } catch (e) {
      setError((e as Error)?.message || 'Couldn’t make the link. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const copy = async () => {
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2400)
    } catch {
      setError('Couldn’t copy it. Press and hold the link to copy it yourself.')
    }
  }

  if (!url)
    return (
      <div className="pl-parent">
        <button type="button" className="pl-lnk" onClick={() => void make()} disabled={busy}>
          {busy && <Loader2 className="pl-spin" aria-hidden="true" />}
          Someone else is paying? Send them a link
        </button>
        {error && <p className="pl-err" role="alert">{error}</p>}
      </div>
    )

  const text = `${firstName ? `${firstName} here. ` : ''}Can you pay for my StudySquare? It’s for 30 days of lessons and quizzes: ${url}`
  return (
    <div className="pl-parent pl-parent-on">
      <p>
        <b>Send this to whoever is paying.</b> It opens a page with your name and the price. They don’t need an account, and it works for 14 days.
      </p>
      <input readOnly value={url} aria-label="Payment link" onFocus={(e) => e.currentTarget.select()} />
      <div>
        <a className="pl-b2" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
          <MessageCircle aria-hidden="true" />
          WhatsApp
        </a>
        <button type="button" className="pl-b2" onClick={() => void copy()}>
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          <span aria-live="polite">{copied ? 'Copied' : 'Copy link'}</span>
        </button>
      </div>
      {error && <p className="pl-err" role="alert">{error}</p>}
    </div>
  )
}
