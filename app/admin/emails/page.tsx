'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Check, Circle, Loader2, Send } from 'lucide-react'
import { adminFetch } from '@/components/admin/adminFetch'
import { Panel } from '@/components/admin/Panel'
import { write, type Email } from '@/lib/mailer/templates'

interface Overview {
  setup: { account: boolean; tables: boolean; scheduler: boolean; on: boolean }
  from: string; dailyMax: number; you: string | null
  sent: { kind: string; today: number; week: number; ever: number }[]
  posts: { id: string; subject: string; audience: string; status: string; created_at: string; sent: number }[]
  audiences: { key: string; label: string; people: number }[]
}
interface Waiting { looked: number; counts: Record<string, number>; stopped: string | null }

const AUTO: { label: string; when: string; email: Email }[] = [
  { label: 'Welcome', when: 'Once, soon after signing up', email: { kind: 'welcome', name: 'Aline', hasPlan: false, tried: false } },
  { label: 'First quiz', when: 'Once, two days on, if they haven’t taken one', email: { kind: 'first', name: 'Aline' } },
  { label: 'Today’s session', when: 'From 4 pm on a study day, if they haven’t studied', email: { kind: 'session', name: 'Aline', streak: 4, daysToExam: 44, cardsDue: 12, paid: true } },
  { label: 'Homework due', when: 'From 4 pm the day before', email: { kind: 'homework', name: 'Aline', id: 'x', title: 'Cell structure', today: false } },
  { label: 'Their week', when: 'Sundays from 4 pm', email: { kind: 'weekly', name: 'Aline', days: 4, quizzes: 3, average: 72, best: { subject: 'Biology', pct: 85 }, cardsDue: 12, tip: 0 } },
  { label: 'Subscription ending', when: 'Three days before', email: { kind: 'ending', name: 'Aline', until: '2027-01-10', today: '2027-01-07' } },
  { label: 'Subscription ended', when: 'The day after', email: { kind: 'ended', name: 'Aline', until: '2027-01-06', today: '2027-01-07' } },
]
const NAME: Record<string, string> = { ...Object.fromEntries(AUTO.map((a) => [a.email.kind, a.label])), news: 'Articles and news' }
const STATUS: Record<string, string> = { sending: 'Sending', sent: 'Sent', stopped: 'Stopped' }
const field = 'w-full rounded-xl border border-ss-line bg-ss-panel px-3.5 py-2.5 text-[15px] font-medium text-ss-ink outline-none focus:border-ss-accent'

/** The email itself, drawn by the same code that sends it. */
function Preview({ email }: { email: Email }) {
  const { subject, html } = useMemo(() => write(email, { site: '', stop: '#' }), [email])
  return (
    <div className="overflow-hidden rounded-2xl border border-ss-line">
      <p className="border-b border-ss-line bg-ss-panel px-4 py-3 text-[14px] font-bold">{subject || 'No subject yet'}</p>
      {/* No scripts, no links out: it is a picture of the email. */}
      <iframe title="How the email looks" sandbox="" srcDoc={html} className="block h-[620px] w-full bg-white" />
    </div>
  )
}

export default function AdminEmailsPage() {
  const [data, setData] = useState<Overview | null>(null)
  const [error, setError] = useState('')
  const [waiting, setWaiting] = useState<Waiting | 'loading' | null>(null)
  const [auto, setAuto] = useState(0)
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [audience, setAudience] = useState('students')
  const [code, setCode] = useState('')
  const [tested, setTested] = useState('')
  const [busy, setBusy] = useState<'test' | 'send' | null>(null)
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null)

  const load = useCallback(async () => {
    try {
      setData((await adminFetch<{ data: Overview }>('/api/admin/emails')).data)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  useEffect(() => { void load() }, [load])

  const draft = JSON.stringify([subject, body, audience])
  const people = data?.audiences.find((a) => a.key === audience)?.people ?? 0
  const post = (action: string, more: object = {}) => adminFetch<{ to?: string; people?: number }>('/api/admin/emails', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, subject, body, audience, ...more }) })

  const act = async (what: 'test' | 'send') => {
    setBusy(what)
    setNote(null)
    try {
      const r = await post(what, { code })
      if (what === 'test') {
        setTested(draft)
        setNote({ text: `Sent to ${r.to}. The code is at the top of it.` })
      } else {
        setSubject(''); setBody(''); setCode(''); setTested('')
        setNote({ text: `On its way to ${r.people} people. It goes out in rounds, up to ${data?.dailyMax} emails a day in all.` })
        void load()
      }
    } catch (e) {
      setNote({ text: (e as Error).message, bad: true })
    } finally {
      setBusy(null)
    }
  }
  const stop = async (id: string) => {
    try {
      await post('stop', { id })
      void load()
    } catch (e) {
      setNote({ text: (e as Error).message, bad: true })
    }
  }

  const setup = data && [
    { ok: data.setup.tables, text: 'Database ready', help: 'migrations/add-notes-and-emails.sql' },
    { ok: data.setup.account, text: `Email account: ${data.from}`, help: 'SMTP_USER and SMTP_PASS' },
    { ok: data.setup.scheduler, text: 'Scheduler secret set', help: 'EMAIL_CRON_SECRET' },
    { ok: data.setup.on, text: 'Sending is on', help: 'EMAIL_SEND_ON = true' },
  ]
  const off = !!setup && setup.some((s) => !s.ok)

  return (
    <main className="min-h-screen bg-ss-canvas px-5 py-8 text-ss-ink sm:px-8">
      <div className="mx-auto max-w-6xl">
        <Link href="/admin" className="inline-flex items-center gap-2 text-sm font-bold text-ss-accent"><ArrowLeft className="h-4 w-4" /> Platform dashboard</Link>
        <h1 className="mt-3 text-3xl font-black tracking-tight">Emails</h1>
        <p className="mt-1 text-sm font-semibold text-ss-slate">What StudySquare sends by itself, and a place to write to everyone.</p>

        {error && <p role="alert" className="mt-6 rounded-2xl border border-ss-line bg-ss-panel p-5 text-sm font-bold">{error}</p>}
        {!data && !error && <div className="grid h-60 place-items-center"><Loader2 className="h-7 w-7 animate-spin text-ss-accent" /></div>}

        {data && setup && (
          <div className="mt-6 grid gap-5">
            <Panel title={off ? 'No emails are going out yet' : 'Emails are going out'} hint={off ? 'Each of these has to be done once, in Amplify.' : `At most ${data.dailyMax} a day.`}>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {setup.map((s) => (
                  <li key={s.help} className="flex gap-2.5">
                    {s.ok ? <Check className="mt-0.5 h-5 w-5 shrink-0 text-ss-good" aria-label="Done" /> : <Circle className="mt-0.5 h-5 w-5 shrink-0 text-ss-slate" aria-label="To do" />}
                    <span className="min-w-0"><span className="block break-words text-[14px] font-bold">{s.text}</span><span className="block break-words text-[12px] font-medium text-ss-slate">{s.help}</span></span>
                  </li>
                ))}
              </ul>
            </Panel>

            <Panel title="Write to everyone" hint="An article, a study tip, something new. It goes only to people who left news on.">
              <div className="grid gap-6 lg:grid-cols-2">
                <div className="grid content-start gap-4">
                  <label className="grid gap-1.5 text-[13px] font-bold">For
                    <select value={audience} onChange={(e) => setAudience(e.target.value)} className={field}>
                      {data.audiences.length ? data.audiences.map((a) => <option key={a.key} value={a.key}>{a.label} ({a.people})</option>) : <option value="students">All students</option>}
                    </select>
                  </label>
                  <label className="grid gap-1.5 text-[13px] font-bold">Subject
                    <input value={subject} maxLength={120} onChange={(e) => setSubject(e.target.value)} className={field} />
                  </label>
                  <label className="grid gap-1.5 text-[13px] font-bold">Email
                    <textarea value={body} rows={12} onChange={(e) => setBody(e.target.value)} className={`${field} leading-relaxed`} />
                    <span className="text-[12px] font-medium leading-snug text-ss-slate">Leave an empty line between paragraphs. Start a line with “# ” for a heading or “- ” for a list. Write {'{name}'} for their first name, and [words](https://…) for a link.</span>
                  </label>
                  <div className="flex flex-wrap items-end gap-3">
                    <button onClick={() => void act('test')} disabled={!!busy || !data.setup.account} className="rounded-xl border border-ss-line bg-ss-panel px-4 py-2.5 text-[14px] font-bold disabled:opacity-50">{busy === 'test' ? 'Sending…' : 'Send me a test'}</button>
                    <label className="grid gap-1.5 text-[13px] font-bold">Code from the test
                      <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="off" placeholder="1234 5678" className={`${field} w-[140px]`} />
                    </label>
                    <button onClick={() => void act('send')} disabled={!!busy || code.replace(/\D/g, '').length !== 8 || !people} className="inline-flex items-center gap-2 rounded-xl bg-ss-accent px-4 py-2.5 text-[14px] font-bold text-white disabled:opacity-50"><Send className="h-4 w-4" />{busy === 'send' ? 'Sending…' : `Send to ${people}`}</button>
                  </div>
                  <p role="status" className={`min-h-5 text-[13px] font-bold ${note?.bad ? 'text-ss-warn' : 'text-ss-slate'}`}>
                    {note?.text ?? (!data.setup.account ? 'A test needs the email account first.' : tested && tested !== draft ? 'You’ve changed it since the test, so it needs a new one.' : 'A test comes to your own inbox with the code that sends the real one.')}
                  </p>
                </div>
                <Preview email={{ kind: 'news', name: 'Aline', subject, body: body || 'Your email shows here as you write it.' }} />
              </div>
            </Panel>

            <Panel title="Sent by itself" hint="One a day at most for each person. Each can turn reminders and the weekly email off.">
              <div className="grid gap-6 lg:grid-cols-2">
                <ul className="grid content-start gap-1">
                  {AUTO.map((a, i) => {
                    const n = data.sent.find((s) => s.kind === a.email.kind)
                    return (
                      <li key={a.label}>
                        <button onClick={() => setAuto(i)} aria-pressed={auto === i} className={`flex w-full items-center justify-between gap-4 rounded-xl px-3.5 py-3 text-left ${auto === i ? 'bg-ss-accent-soft' : 'hover:bg-ss-chip'}`}>
                          <span><span className="block text-[14px] font-bold">{a.label}</span><span className="block text-[12px] font-medium text-ss-slate">{a.when}</span></span>
                          <span className="shrink-0 text-right text-[12px] font-medium text-ss-slate"><b className="block text-[15px] font-extrabold tabular-nums text-ss-ink">{n?.week ?? 0}</b>this week</span>
                        </button>
                      </li>
                    )
                  })}
                  <li className="mt-3 px-3.5">
                    <button
                      onClick={async () => {
                        setWaiting('loading')
                        try { setWaiting((await adminFetch<{ data: Waiting }>('/api/admin/emails?waiting=1')).data) } catch (e) { setWaiting(null); setNote({ text: (e as Error).message, bad: true }) }
                      }}
                      disabled={waiting === 'loading'}
                      className="rounded-xl border border-ss-line bg-ss-panel px-4 py-2.5 text-[14px] font-bold disabled:opacity-50"
                    >{waiting === 'loading' ? 'Counting…' : 'Who would get one right now?'}</button>
                    <p role="status" className="mt-2 text-[13px] font-medium text-ss-slate">
                      {waiting && waiting !== 'loading' && (Object.keys(waiting.counts).length
                        ? `Out of ${waiting.looked} students: ${Object.entries(waiting.counts).map(([k, v]) => `${NAME[k] ?? k} ${v}`).join(', ')}. Nothing was sent.`
                        : `Nobody out of ${waiting.looked} students at this hour. Nothing was sent.`)}
                    </p>
                  </li>
                </ul>
                <Preview email={AUTO[auto].email} />
              </div>
            </Panel>

            {data.posts.length > 0 && (
              <Panel title="What you’ve sent">
                <ul className="grid">
                  {data.posts.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-ss-line py-3 first:border-0">
                      <span className="min-w-0"><span className="block text-[14px] font-bold">{p.subject}</span><span className="block text-[12px] font-medium text-ss-slate">{data.audiences.find((a) => a.key === p.audience)?.label ?? p.audience}, {new Date(p.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span></span>
                      <span className="flex items-center gap-3 text-[13px] font-bold">{STATUS[p.status] ?? p.status}: {p.sent}{p.status === 'sending' && <button onClick={() => void stop(p.id)} className="rounded-lg border border-ss-line px-3 py-1.5">Stop</button>}</span>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
          </div>
        )}
      </div>
    </main>
  )
}
