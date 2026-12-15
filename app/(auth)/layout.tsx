import AuthScene from '@/components/auth/AuthScene'

// Log in, sign up, forgot and reset password, and finishing a Google sign-up
// all sit in one frame, so moving between them keeps the card in place.
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <AuthScene>{children}</AuthScene>
}
