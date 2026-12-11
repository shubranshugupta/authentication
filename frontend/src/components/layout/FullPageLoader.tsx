import { Loader2Icon } from 'lucide-react'

/** While the app finds out whether the user is logged in. Fades in late, so a fast answer shows nothing. */
export function FullPageLoader() {
  return (
    <output className="flex min-h-svh items-center justify-center">
      <div className="animate-delayed-fade-in">
        <Loader2Icon className="size-6 animate-spin text-muted-foreground" aria-hidden />
      </div>
      <span className="sr-only">Loading</span>
    </output>
  )
}
