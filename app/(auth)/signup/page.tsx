import type { Metadata } from 'next'
import SignupForm from '@/components/SignupForm'

export const metadata: Metadata = { title: 'Create your account | StudySquare' }

export default function SignupPage() {
  return <SignupForm />
}
