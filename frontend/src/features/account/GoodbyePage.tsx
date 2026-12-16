import { Link } from 'react-router'
import { AuthCard } from '@/components/layout/AuthCard'
import { Button } from '@/components/ui/button'
import { appName } from '@/lib/config'

/** After deleting the account. */
export function GoodbyePage() {
  return (
    <AuthCard title="Your account was deleted" description="Everything is gone, and every device was logged out.">
      <p className="mb-4 text-sm text-muted-foreground">
        Thanks for having used {appName()}. You’re welcome back anytime.
      </p>
      <Button asChild size="lg" className="w-full" variant="outline">
        <Link to="/register">Create a new account</Link>
      </Button>
    </AuthCard>
  )
}
