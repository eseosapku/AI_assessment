import type { Metadata } from 'next'
import { Suspense } from 'react'
import ResetPasswordForm from '@/components/ResetPasswordForm'

export const metadata: Metadata = { title: 'Choose a new password | StudySquare' }

// The form reads the email from the address, which needs a Suspense boundary.
export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordForm />
    </Suspense>
  )
}
