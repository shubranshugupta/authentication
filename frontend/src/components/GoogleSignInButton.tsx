import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { GOOGLE_SIGN_IN_URL, PROVIDERS_QUERY_KEY, getProviders } from '@/lib/api/auth'
import { rememberGoogleNext } from '@/lib/auth/google-next'

/**
 * "Continue with Google", then an "or" before the form. Shown only when the backend has
 * Google sign-in set up; if it can't say, the password form is still there.
 */
export function GoogleSignInButton({ next }: { next?: string | null }) {
  const providers = useQuery({
    queryKey: PROVIDERS_QUERY_KEY,
    queryFn: getProviders,
    staleTime: Infinity, // a backend setting: it doesn't change while the page is open
    retry: false,
  })
  if (!providers.data?.google) return null

  return (
    <div className="mb-6 space-y-6">
      <Button asChild variant="outline" size="lg" className="w-full">
        {/* A link, not fetch: the browser goes to the backend, then to Google, then back. */}
        <a href={GOOGLE_SIGN_IN_URL} onClick={() => rememberGoogleNext(next)}>
          <GoogleLogo />
          Continue with Google
        </a>
      </Button>
      <div className="flex items-center gap-3 text-xs text-muted-foreground uppercase">
        <Separator className="flex-1" />
        or
        <Separator className="flex-1" />
      </div>
    </div>
  )
}

/** Google's "G", in its own colours, as its sign-in branding guidelines ask. */
function GoogleLogo() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  )
}
