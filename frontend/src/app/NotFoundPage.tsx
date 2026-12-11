import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { useDocumentTitle } from '@/lib/use-document-title'

export function NotFoundPage() {
  useDocumentTitle('Page not found')
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-4 px-4 text-center">
      <p className="text-sm font-semibold text-primary tabular-nums">404</p>
      <h1 className="text-3xl font-semibold">Page not found</h1>
      <p className="max-w-sm text-muted-foreground">The page you’re looking for doesn’t exist, or it has moved.</p>
      <Button asChild className="mt-2">
        <Link to="/">Go home</Link>
      </Button>
    </div>
  )
}
