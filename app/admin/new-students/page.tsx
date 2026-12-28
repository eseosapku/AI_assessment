'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { adminFetch } from '@/components/admin/adminFetch'
import { Panel } from '@/components/admin/Panel'
import type { NewStudents } from '@/lib/admin/new-students'
import { longDay } from '@/lib/study-days'

const SPANS = [{ days: 28, label: '4 weeks' }, { days: 56, label: '8 weeks' }, { days: 182, label: '6 months' }]

/** Where new students stop: how far each person who signed up has got, and the step most of them never leave. */
export default function NewStudentsPage() {
  const [days, setDays] = useState(56)
  const [data, setData] = useState<NewStudents | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    setError('')
    adminFetch<{ data: NewStudents }>(`/api/admin/new-students?days=${days}`)
      .then((b) => { if (live) setData(b.data) })
      .catch((e: Error) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [days])

  const steps = data?.steps ?? []
  const all = steps[0]?.count ?? 0
  // Paying is the end of the road, not a place to be stuck.
  const stuck = steps.filter((s) => s.key !== 'paid').reduce<NewStudents['steps'][number] | null>((a, s) => (s.last > (a?.last ?? 0) ? s : a), null)

  return (
    <main className="min-h-screen bg-ss-canvas px-5 py-8 text-ss-ink sm:px-8">
      <div className="mx-auto max-w-5xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Link href="/admin" className="inline-flex items-center gap-2 text-sm font-bold text-ss-accent"><ArrowLeft className="h-4 w-4" /> Platform dashboard</Link>
            <h1 className="mt-3 text-3xl font-black tracking-tight">New students</h1>
            <p className="mt-1 text-sm font-semibold text-ss-slate">How far each person who signed up has got, and where they stop.</p>
          </div>
          <div className="flex rounded-xl bg-ss-chip p-1" role="group" aria-label="Signed up in the last">
            {SPANS.map((s) => (
              <button key={s.days} onClick={() => setDays(s.days)} aria-pressed={days === s.days} className={`rounded-lg px-3.5 py-2 text-[13px] font-bold ${days === s.days ? 'bg-ss-panel text-ss-ink shadow-sm' : 'text-ss-slate'}`}>{s.label}</button>
            ))}
          </div>
        </div>

        {error && <p role="alert" className="mt-6 rounded-2xl border border-ss-line bg-ss-panel p-5 text-sm font-bold">{error}</p>}
        {!data && !error && <div className="grid h-60 place-items-center"><Loader2 className="h-7 w-7 animate-spin text-ss-accent" /></div>}

        {data && (
          <div className={`mt-6 grid gap-5 ${data.days !== days ? 'opacity-60' : ''}`}>
            <Panel
              title={all === 0 ? 'Nobody signed up in this time' : stuck ? (stuck.key === 'signed_up' ? 'Most never start' : `Most stop after: ${stuck.label.toLowerCase()}`) : 'Everyone went all the way'}
              hint={all > 0 && stuck ? stuck.key === 'signed_up' ? `${stuck.last} of ${all} signed up and did nothing else.` : `${stuck.last} of ${all} got that far and no further.` : undefined}
              method={`Students who signed up in the last ${data.days} days and everything they have done since. Steps can happen in any order, so each share is of everyone who signed up. ${data.paywallSince ? `Seeing the payment screen is recorded from ${longDay(data.paywallSince)}; before that, only people who started to pay are counted.` : 'Only people who started to pay count as having seen the payment screen until its record is switched on.'}`}
            >
              <ol className="grid gap-4">
                {steps.map((s) => (
                  <li key={s.key} className="grid items-center gap-x-5 gap-y-1.5 sm:grid-cols-[210px_minmax(0,1fr)_150px]">
                    <div>
                      <p className="text-[14px] font-bold">{s.label}</p>
                      <p className="text-[12px] font-medium leading-snug text-ss-slate">{s.meaning}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="h-7 min-w-0 flex-1 overflow-hidden rounded-lg bg-ss-chip">
                        <div className="h-full rounded-lg" style={{ width: s.count ? `${Math.max(1.5, s.ofAll)}%` : 0, backgroundColor: s.key === 'signed_up' ? 'var(--ss-slate)' : 'var(--ss-accent)' }} />
                      </div>
                      <p className="w-[84px] shrink-0 text-[13px] font-semibold tabular-nums text-ss-slate"><b className="text-[15px] font-extrabold text-ss-ink">{s.count}</b>{s.key !== 'signed_up' && ` (${s.ofAll}%)`}</p>
                    </div>
                    <p className={`text-[13px] sm:text-right ${s === stuck ? 'font-extrabold text-ss-warn' : 'font-semibold text-ss-slate'}`}>{s.key === 'paid' ? '' : s.last === 0 ? 'nobody stopped here' : `${s.last} stopped here`}</p>
                  </li>
                ))}
              </ol>
            </Panel>

            <Panel title="Week by week" hint="The newest weeks have had less time to get anywhere.">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] text-left text-[14px] tabular-nums">
                  <thead className="text-[13px] text-ss-slate"><tr>{['Week of', 'Signed up', 'Quiz', 'Lesson', 'Payment screen', 'Paid'].map((h, i) => <th key={h} className={`pb-2 font-bold ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
                  <tbody>
                    {data.weeks.map((w) => (
                      <tr key={w.week} className="border-t border-ss-line">
                        <td className="py-2.5 font-bold">{longDay(w.week)}</td>
                        {[w.signedUp, w.quiz, w.lesson, w.paywall, w.paid].map((n, i) => <td key={i} className={`text-right font-semibold ${n ? '' : 'text-ss-slate'}`}>{n}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>
        )}
      </div>
    </main>
  )
}
