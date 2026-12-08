'use client'

import { useEffect, useState } from 'react'
import { BookOpen, FlaskConical, Target } from 'lucide-react'
import { useAuth } from '@/components/AuthProvider'
import { getFocus, setFocus, type FocusId } from '@/lib/onboarding'
import { examPrepAvailable } from '@/lib/countries'
import { focusOptions } from './model'
import { radioKeys, Section, useFlash } from './parts'

const ICON = { grades: Target, exams: BookOpen, explore: FlaskConical } as const

/** Study: the focus, which sets what Home leads with. A tap saves it. */
export default function StudySection() {
  const { user } = useAuth()
  const flash = useFlash()
  const [focus, setFocusState] = useState<FocusId | null>(null)
  useEffect(() => { setFocusState(getFocus(user?.id)) }, [user?.id])
  if (!user) return null
  const opts = focusOptions(user.country)
  // With nothing chosen yet, the first option takes the Tab stop.
  const stop = opts.some((o) => o.id === focus) ? focus : opts[0]?.id
  const choose = (id: FocusId) => {
    if (id === focus) return
    setFocus(user.id, id)
    setFocusState(id)
    flash.show()
  }
  return (
    <Section k="study" sub="Your focus sets what Home leads with." flash={flash}>
      <div className="st-foci" role="radiogroup" aria-label="Your focus" onKeyDown={radioKeys}>
        {opts.map(({ id, title, help }) => {
          const Icon = ICON[id]
          return (
            <button key={id} type="button" role="radio" className="st-fo" aria-checked={focus === id} tabIndex={stop === id ? 0 : -1} onClick={() => choose(id)}>
              <Icon aria-hidden="true" />
              <b>{title}</b>
              <small>{help}</small>
            </button>
          )
        })}
      </div>
      {!examPrepAvailable(user.country) && <p className="st-fine">National exams practice shows for students in Nigeria (WAEC and JAMB).</p>}
    </Section>
  )
}
