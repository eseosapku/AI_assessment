import type { Metadata } from 'next'
import ForgotPasswordForm from '@/components/ForgotPasswordForm'

export const metadata: Metadata = { title: 'Forgot your password? | StudySquare' }

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />
}
