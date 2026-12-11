import { KeyRoundIcon } from 'lucide-react'
import { Link } from 'react-router'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'

/**
 * For an account made by signing in with Google: its password is random and nobody knows
 * it, so the pages that ask for the current password show this instead.
 */
export function SetPasswordFirst({ email, action }: { email: string; action: string }) {
  return (
    <Alert>
      <KeyRoundIcon aria-hidden />
      <AlertTitle>Set a password first</AlertTitle>
      <AlertDescription>
        <p>
          Your account was made by signing in with Google, so it has no password yet. To {action}, set one with “Forgot
          password”: we’ll email you a code.
        </p>
        <Button asChild variant="outline" size="sm" className="mt-2">
          <Link to="/forgot-password" state={{ email }}>
            Set a password
          </Link>
        </Button>
      </AlertDescription>
    </Alert>
  )
}
