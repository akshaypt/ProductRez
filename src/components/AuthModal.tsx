import { useApp } from '../state/app'
import { SignInDialog } from './auth/SignInDialog'

/** Sign-in inside the app: the shared dialog, with the reason the app asked for. */
export function AuthModal() {
  const { authOpen, closeAuth, authReason, toast } = useApp()
  return <SignInDialog open={authOpen} reason={authReason || undefined} onClose={closeAuth} onDone={() => { closeAuth(); toast('Signed in') }} />
}
