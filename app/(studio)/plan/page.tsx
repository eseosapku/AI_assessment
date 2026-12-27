import type { Metadata } from 'next'
import PlanPage from '@/components/plan/PlanPage'

export const metadata: Metadata = { title: 'Study plan · StudySquare' }

export default function Page() {
  return <PlanPage />
}
