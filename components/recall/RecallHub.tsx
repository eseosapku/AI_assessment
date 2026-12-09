'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ArrowRight, Check, RotateCw } from 'lucide-react'
import { useAuth } from '@/components/AuthProvider'
import ProductTour from '@/components/studio/ProductTour'
import { Kana } from '@/components/studylab/kana/Kana'
import { PbTile } from '@/components/practice/Tiles'
import ComingBack from '@/components/recall/ComingBack'
import { backfillRecall, fetchRecallSummary } from '@/lib/recall/client'
import { kanaLine } from '@/lib/recall/kana-line'
import {
  SHORT_SESSION, cardsWord, dueSource, hubDecks, hubKanaContext, hubState, nextBackLine, reviewMinutes,
  type HubDeck, type HubState,
} from '@/lib/recall/hub-view'
import type { RecallForecast, RecallSummary } from '@/lib/recall/types'
import type { KanaProps } from '@/lib/studylab/kana/poses'
import '@/components/practice/practice.css'
import './recall.css'

/** Where Start review goes. The review reads `limit` for "Or just 20 now" (Task R4). */
const REVIEW_HREF = '/recall/review'

/**
 * Pulls missed questions from past quizzes into Recall once per open. Two calls at
 * once (React's development double effect, or a quick second visit) share one
 * request: the route checks "not carded yet" and then inserts, so two at once
 * would each card the same quiz.
 */
const backfills = new Map<string, Promise<{ decksAdded: number; cardsAdded: number }>>()
function backfillOnce(userId: string): Promise<{ decksAdded: number; cardsAdded: number }> {
  let p = backfills.get(userId)
  if (!p) {
    p = backfillRecall(userId).finally(() => backfills.delete(userId))
    backfills.set(userId, p)
  }
  return p
}

/** Kana's look for each state (the mockup's talk, happy and wave). */
const POSE: Record<HubState, Partial<KanaProps>> = {
  due: { pose: 'open', look: { x: -0.6, y: 0.45 } },
  busy: { pose: 'open', look: { x: -0.6, y: 0.45 } },
  clear: { pose: 'happy', blush: true, wingT: 0.8, wingL: 0.8 },
  new: { pose: 'open', look: { x: 0.6, y: 0.35 }, wingT: 0.85, tilt: 2 },
}

/** Kana's line with its first count in bold ("<b>7 cards</b> are due."), as in the mockup. */
function withBold(text: string): ReactNode {
  const m = /\d+(?: cards?)?/.exec(text)
  if (!m) return text
  return <>{text.slice(0, m.index)}<b>{m[0]}</b>{text.slice(m.index + m[0].length)}</>
}

const EMPTY_FORECAST: RecallForecast = { today: 0, days: [], later: 0, kept: 0 }

/** When the summary can't be loaded. */
const ERROR_POSE: Partial<KanaProps> = { pose: 'concerned' }
const ERROR_LINE = 'I couldn\u2019t get your cards just now. Let\u2019s try again.'

/**
 * Recall's hub: how many cards are due today and Start review; the decks they
 * came from; the cards kept for good; and Coming back, every card filed under
 * the day it returns. Built from the approved mockup (.superpowers/recall-v4).
 * Four states: due (or busy, with a shorter session), all clear, and new; and,
 * when the summary can't be loaded, an error with Try again in the button's place
 * (never "No cards yet" for a student who has cards).
 */
export default function RecallHub() {
  const { user } = useAuth()
  const [summary, setSummary] = useState<RecallSummary | null>(null)
  const [failed, setFailed] = useState(false)
  /** Try again: a new attempt, and the button says so while it runs. */
  const [attempt, setAttempt] = useState(0)
  const [retrying, setRetrying] = useState(false)
  /** Backfill has finished (and, if it carded anything, the summary has been loaded again). */
  const [settled, setSettled] = useState(false)

  // The summary loads straight away; backfill runs beside it (it can wait up to 30 s on its lock) and, only if it
  // carded something new, the summary loads once more. A slow first answer never overwrites a newer one.
  useEffect(() => {
    if (!user?.id) return
    const userId = user.id
    let live = true
    let asked = 0
    let shown = 0
    const load = async () => {
      const mine = ++asked
      try {
        const s = await fetchRecallSummary(userId)
        if (!live || mine < shown) return
        shown = mine
        setSummary(s)
        setFailed(false)
      } catch {
        if (live && mine === asked) setFailed(true)
      } finally {
        if (live && mine === asked) setRetrying(false)
      }
    }
    void load()
    // A student whose cards only come from backfill has none until it finishes: until then "No cards yet" would be
    // a flash of the wrong page, so an empty summary counts as still loading (below).
    backfillOnce(userId)
      .then(async (r) => { if (live && (r.cardsAdded > 0 || r.decksAdded > 0)) await load() }, () => undefined)
      .finally(() => { if (live) setSettled(true) })
    return () => {
      live = false
    }
  }, [user?.id, attempt])

  const tryAgain = () => {
    setRetrying(true)
    setAttempt((n) => n + 1)
  }
  const error = failed && !summary

  const view = useMemo(() => {
    if (!summary) return null
    if (!settled && (Number(summary.total_cards) || 0) === 0) return null
    const now = new Date()
    const decks = hubDecks(summary.decks ?? [])
    const state = hubState(summary)
    const line = kanaLine(hubKanaContext(summary, decks, now))
    return { decks, state, line, forecast: summary.forecast ?? EMPTY_FORECAST }
  }, [summary, settled])

  const state = view?.state ?? 'due'
  const ready = Boolean(view) || error
  const due = Math.max(0, Number(summary?.due_today) || 0)
  const families = view?.decks.map((d) => d.family)
  const source = dueSource(summary?.decks ?? [])
  const text =
    state === 'new'
      ? { kicker: 'Recall', title: 'No cards yet', meta: 'Get a question wrong in a quiz and it becomes a card. It comes back here just before you’d forget it.' }
      : state === 'clear'
        ? { kicker: 'Today', title: 'All done', meta: nextBackLine(view?.forecast) }
        : { kicker: 'Due today', title: cardsWord(due), meta: `About ${reviewMinutes(due)} min${source ? ` · ${source}` : ''}` }

  return (
    <div className="rc">
      <h1 className="sr-only">Recall</h1>
      <div className="rc-hub">
        <div className="rc-head">
          <span className="rc-perch" aria-hidden="true">
            <Kana size={88} {...(error ? ERROR_POSE : view ? POSE[state] : POSE.due)} />
          </span>
          <p className="rc-bub" aria-live="polite" data-on={ready ? 'true' : 'false'}>
            {error ? ERROR_LINE : view && withBold(view.line.text)}
          </p>
        </div>

        <section className="rc-today" aria-labelledby="rc-t" data-tour="recall-due">
          {view ? (
            <TodayStack state={state} decks={view.decks} due={due} />
          ) : error ? (
            <div className="rc-stack pb-f-craft" aria-hidden="true">
              <div className="rc-dk rc-d1 rc-empty"><RotateCw strokeWidth={2.6} /></div>
            </div>
          ) : (
            <span className="rc-stack" aria-hidden="true" />
          )}
          <div className="rc-tx">
            <div className="rc-tx-top">
              {error ? (
                <>
                  <p className="rc-rk">Recall</p>
                  <h2 id="rc-t" className="rc-t">Couldn&rsquo;t load your cards</h2>
                  <p className="rc-m">Your cards are safe. Check your connection, then try again.</p>
                </>
              ) : !view ? (
                <>
                  <p className="sr-only" role="status">Loading your cards</p>
                  <p className="rc-rk" aria-hidden="true"><span className="rc-sk" style={{ width: 110, height: '1em' }} /></p>
                  <h2 id="rc-t" className="rc-t"><span className="sr-only">Today</span><span className="rc-sk" style={{ width: '60%', height: '1em' }} aria-hidden="true" /></h2>
                  <p className="rc-m" aria-hidden="true"><span className="rc-sk" style={{ width: '75%', height: '1em' }} /></p>
                </>
              ) : (
                <>
                  <p className={`rc-rk${state === 'due' || state === 'busy' ? ' rc-due' : ''}`}>{text.kicker}</p>
                  <h2 id="rc-t" className="rc-t">{text.title}</h2>
                  <p className="rc-m">{text.meta}</p>
                </>
              )}
            </div>
            {/* The button has one place in every state; the short-session link hangs under it. */}
            <div className="rc-go">
              {error ? (
                <button type="button" className="rc-cta" onClick={tryAgain} disabled={retrying} aria-disabled={retrying || undefined}>
                  {retrying ? 'Trying again\u2026' : 'Try again'}<RotateCw aria-hidden="true" />
                </button>
              ) : !view ? (
                <span className="rc-sk" style={{ width: 196, height: 56, borderRadius: 999 }} aria-hidden="true" />
              ) : state === 'new' ? (
                <Link className="rc-cta" href="/practice">Take your first quiz<ArrowRight aria-hidden="true" /></Link>
              ) : state === 'clear' ? (
                <Link className="rc-cta rc-ghost" href="/practice">Take a quiz</Link>
              ) : (
                <>
                  <Link className="rc-cta" href={REVIEW_HREF}>Start review<ArrowRight aria-hidden="true" /></Link>
                  {state === 'busy' && (
                    <Link className="rc-alt" href={`${REVIEW_HREF}?limit=${SHORT_SESSION}`}>
                      {`Or just ${SHORT_SESSION} now · about ${reviewMinutes(SHORT_SESSION)} min`}
                    </Link>
                  )}
                </>
              )}
            </div>
          </div>
        </section>

        <ComingBack
          forecast={view?.forecast ?? EMPTY_FORECAST}
          families={families}
          loading={!view && !error}
          blank={error}
          note={state === 'new' ? 'Your cards will line up here by the day they come back.' : error ? 'Your cards will line up here once they load.' : undefined}
        />

        <aside className="rc-side" aria-label="Your cards">
          <section className="rc-panel rc-decks-p" aria-labelledby="rc-dh" data-tour="recall-decks">
            <div className="rc-ph">
              <h2 id="rc-dh" className="rc-lh">{state === 'new' ? 'How Recall works' : 'Your decks'}</h2>
              {view && state !== 'new' && <span className="rc-pn">{cardsWord(Math.max(0, Number(summary?.total_cards) || 0))}</span>}
            </div>
            {error ? (
              <p className="rc-note">Your decks show here once your cards load.</p>
            ) : !view ? (
              <div className="rc-decks" aria-hidden="true">
                {[0, 1, 2, 3].map((i) => <span key={i} className="rc-sk" style={{ height: 46, margin: '4px 0' }} />)}
              </div>
            ) : state === 'new' ? (
              <ol className="rc-how">
                <li><b>1</b><span>Take a quiz. Any question you miss is kept.</span></li>
                <li><b>2</b><span>It becomes a card here, in a deck for that quiz.</span></li>
                <li><b>3</b><span>It comes back just before you&rsquo;d forget it, then less and less often.</span></li>
              </ol>
            ) : (
              // Scrolls inside its panel on a laptop, so it can be reached by keyboard too.
              <ul className="rc-decks" tabIndex={0} aria-labelledby="rc-dh">
                {view.decks.map((d) => <DeckRow key={d.key} deck={d} />)}
              </ul>
            )}
          </section>
          <KeptForGood kept={view ? Math.max(0, Number(view.forecast.kept) || 0) : null} decks={view?.decks ?? []} failed={error} />
        </aside>
      </div>
      <ProductTour id="recall" />
    </div>
  )
}

/** Today's cards as a small deck: the top deck's card in front, two more behind; an empty place when all clear; an example when new. */
function TodayStack({ state, decks, due }: { state: HubState; decks: HubDeck[]; due: number }) {
  if (state === 'clear') {
    return (
      <div className="rc-stack pb-f-life" aria-hidden="true">
        <div className="rc-dk rc-d1 rc-empty"><Check strokeWidth={2.6} /></div>
      </div>
    )
  }
  if (state === 'new') {
    return (
      <div className="rc-stack pb-f-life" aria-hidden="true">
        <div className="rc-dk rc-d1 rc-ex pb-f-life">
          <span className="rc-ex-tag">Example</span>
          <div className="rc-dk-h">
            <PbTile art="/gap-art/life-plant-nutrition.v1.svg" family="life" tone="solid" />
            <span><b>Plant nutrition</b><small>Biology</small></span>
          </div>
          <p className="rc-exq">Which gas do leaves take in for photosynthesis?</p>
        </div>
      </div>
    )
  }
  const withDue = decks.filter((d) => d.due > 0)
  const top = withDue[0] ?? decks[0]
  if (!top) return <span className="rc-stack" aria-hidden="true" />
  const behind = (i: number) => (withDue[i] ?? withDue[withDue.length - 1] ?? top).family
  return (
    <div className={`rc-stack pb-f-${top.family}`} aria-hidden="true">
      {due > 2 && <span className={`rc-dk rc-d3 pb-f-${behind(2)}`} />}
      {due > 1 && <span className={`rc-dk rc-d2 pb-f-${behind(1)}`} />}
      <div className={`rc-dk rc-d1 pb-f-${top.family}`}>
        <div className="rc-dk-h">
          <PbTile art={top.art} family={top.family} tone="solid" />
          <span>
            <b>{top.name}</b>
            <small>{top.subject ? `${top.subject} · ` : ''}{cardsWord(top.due)}</small>
          </span>
        </div>
        {top.fromQuiz && <p className="rc-from">From your {top.chapter ? `${top.chapter} quiz` : top.name}</p>}
        <span className="rc-qm">?</span>
      </div>
    </div>
  )
}

function DeckRow({ deck }: { deck: HubDeck }) {
  return (
    <li className="rc-deck">
      <PbTile art={deck.art} family={deck.family} tone="solid" />
      <span className="rc-dtx">
        <b title={deck.name}>{deck.name}</b>
        <small>{deck.subject ? `${deck.subject} · ` : ''}{cardsWord(deck.cards)}</small>
      </span>
      <span className={`rc-dn${deck.due ? '' : ' rc-z'}`}>{deck.due ? `${deck.due} due` : 'None due'}</span>
    </li>
  )
}

/** Cards right again and again: their count, and a few of the chapters' pictures. */
function KeptForGood({ kept, decks, failed = false }: { kept: number | null; decks: HubDeck[]; failed?: boolean }) {
  const tiles = decks.filter((d, i) => decks.findIndex((x) => (x.art ?? x.key) === (d.art ?? d.key)) === i).slice(0, 5)
  return (
    <section className="rc-panel rc-kept" aria-labelledby="rc-kh">
      <h2 id="rc-kh" className="rc-rk">Kept for good</h2>
      {failed ? (
        <p className="rc-kp">Shown once your cards load.</p>
      ) : kept === null ? (
        <>
          <span className="rc-sk" style={{ width: 120, height: 26, marginTop: 4 }} aria-hidden="true" />
          <span className="rc-sk" style={{ width: '90%', height: 14, marginTop: 6 }} aria-hidden="true" />
          <span className="rc-sk" style={{ width: '60%', height: 14, marginTop: 2 }} aria-hidden="true" />
          <span className="rc-sk" style={{ width: 150, height: 34, marginTop: 6 }} aria-hidden="true" />
        </>
      ) : (
        <>
          <b className="rc-kn">{kept ? cardsWord(kept) : 'None yet'}</b>
          <p className="rc-kp">
            {kept
              ? 'You got these right again and again. They come back about once a month, just to check.'
              : 'Cards you get right again and again end up here.'}
          </p>
          {kept > 0 && tiles.length > 0 && (
            <span className="rc-ktiles" aria-hidden="true">
              {tiles.map((d) => <PbTile key={d.key} art={d.art} family={d.family} tone="solid" />)}
            </span>
          )}
        </>
      )}
    </section>
  )
}
