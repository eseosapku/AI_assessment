import type { Metadata } from 'next'
import CompleteProfileForm from '@/components/CompleteProfileForm'

export const metadata: Metadata = { title: 'Nearly there | StudySquare' }

export default function CompleteProfilePage() {
  return <CompleteProfileForm />
}
