'use client'

import { Check, Sparkles } from 'lucide-react'
import { useSubscription } from '@/components/SubscriptionProvider'
import { planLine } from './model'
import { Row, Section } from './parts'

/** Subscription: the real state from useSubscription; Subscribe opens the app's own subscribe window. */
export default function SubscriptionSection() {
  const { snapshot, loading, openPaywall } = useSubscription()
  const p = planLine(snapshot, loading)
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
