'use client'

import { Suspense } from 'react'
import { useAuth } from '@/components/AuthProvider'
import PracticeBuilder from '@/components/practice/PracticeBuilder'
import PracticeHub from '@/components/studio/PracticeHub'

// Students build a quiz on the page (teachers never reach /practice: the studio layout sends them to their dashboard).
// PracticeBuilder reads Home's ?chapter= and ?mix= links, so it sits inside Suspense.
//
// A client page, as Progress is, so that Suspense is inside the page's own code. On the first move here the
// browser still has to load that code; a boundary in a server page caught the wait and showed its empty fallback
// mid-move, so the content area flashed blank and Home's paper had no Practice paper to carry into. Loading the
// page itself now suspends above any boundary, so the router keeps Home on screen until Practice can draw, and
// the move plays with both pages there (the Next view-transitions guide: the morph needs the destination to
// render in the same commit as the navigation).
export default function PracticePage() {
  const { user } = useAuth()
  // University students keep the course-and-year quiz builder (FlowForm via PracticeHub); the new builder is school classes only.
  if (user?.educationLevel === 'university') return <PracticeHub />
  return (
    <Suspense fallback={null}>
      <PracticeBuilder />
    </Suspense>
  )
}
