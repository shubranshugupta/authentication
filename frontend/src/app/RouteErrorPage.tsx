import { isRouteErrorResponse, useRouteError } from 'react-router'
import { Button } from '@/components/ui/button'
import { useDocumentTitle } from '@/lib/use-document-title'
import { NotFoundPage } from './NotFoundPage'

/** The router's errorElement: a friendly page instead of a blank screen. */
export function RouteErrorPage() {
  const error = useRouteError()
  useDocumentTitle('Something went wrong')
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFoundPage />
  if (import.meta.env.DEV) console.error(error)

  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-3xl font-semibold">Something went wrong</h1>
      <p className="max-w-sm text-muted-foreground">
        The page couldn’t be shown. Reloading usually helps; if it doesn’t, try again later.
      </p>
      <div className="mt-2 flex gap-2">
        <Button onClick={() => window.location.reload()}>Reload</Button>
        <Button variant="outline" asChild>
          <a href="/">Go home</a>
        </Button>
      </div>
    </div>
  )
}
