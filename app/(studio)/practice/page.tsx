import { Suspense } from 'react'
import PracticeBuilder from '@/components/practice/PracticeBuilder'

// Students build a quiz on the page (teachers never reach /practice: the studio layout sends them to their dashboard).
// PracticeBuilder reads Home's ?chapter= and ?mix= links, so it sits inside Suspense.
export default function PracticePage() {
  return (
    <Suspense fallback={null}>
      <PracticeBuilder />
    </Suspense>
  )
}
