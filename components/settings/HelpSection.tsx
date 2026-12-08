'use client'

import { useEffect, useRef, useState } from 'react'
import { resetTour } from '@/lib/product-tour'
import { Done, Row, Section, useFlash } from './parts'

/** Help: the page tours play again, each as its page is next visited. */
export default function HelpSection() {
  const flash = useFlash()
  const [done, setDone] = useState(false)
  const doneRef = useRef<HTMLSpanElement>(null)
  // The button goes once it is used: the focus moves onto what replaced it, not off the page.
  useEffect(() => { if (done) doneRef.current?.focus({ preventScroll: true }) }, [done])
  return (
    <Section k="help" flash={flash}>
      <Row label="Show me around again" help="The short tours of Home, Practice, LearnSpace, Gap Maps, Progress and Recall play again as you visit each page.">
        {done ? (
          <span ref={doneRef} tabIndex={-1} className="st-done"><Done>{'They’ll play again'}</Done></span>
        ) : (
          <button
            type="button"
            className="st-btn st-btn-s"
            onClick={() => {
              resetTour()
              setDone(true)
              flash.show()
            }}
          >
            Replay the tours
          </button>
        )}
      </Row>
    </Section>
  )
}
