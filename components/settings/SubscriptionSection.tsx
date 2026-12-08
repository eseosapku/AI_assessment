'use client'

import { Check, Sparkles } from 'lucide-react'
import { useSubscription } from '@/components/SubscriptionProvider'
import { planLine } from './model'
import { Row, Section } from './parts'

/** Subscription: the real state from useSubscription; Subscribe opens the app's own subscribe window. */
export default function SubscriptionSection() {
  const { snapshot, ready, openPaywall } = useSubscription()
  // Until this student's own plan is in, the placeholder reads as subscribed: say it is being checked instead.
  // A later refresh (after any profile save) keeps the last real answer on screen.
  const p = planLine(snapshot, !ready)
  return (
    <Section k="plan">
      <Row label={p.title} help={<span role={p.state === 'checking' ? 'status' : undefined}>{p.help}</span>}>
        {p.state === 'active' && (
          <span className="st-pill st-ok"><Check aria-hidden="true" />Active</span>
        )}
        {(p.state === 'free' || p.state === 'ended') && (
          <button type="button" className="st-btn st-btn-p" onClick={() => openPaywall('assessment')}>
            <Sparkles aria-hidden="true" />
            Subscribe
          </button>
        )}
      </Row>
    </Section>
  )
}
