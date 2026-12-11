import { useNavigation } from 'react-router'

/**
 * A thin bar along the top while the router loads the next page: the account and admin
 * pages are separate chunks, fetched the first time they're opened. It fades in only
 * after 0.3 s, so a quick change shows nothing.
 */
export function NavigationProgress() {
  const { state } = useNavigation()
  if (state === 'idle') return null
  return (
    <>
      {/* For screen readers; the bar below is only for the eye. */}
      <progress aria-label="Loading the page" className="sr-only" />
      <div
        aria-hidden
        className="animate-delayed-fade-in fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-primary/20"
      >
        <div className="h-full w-1/3 animate-[navigation-progress_1s_ease-in-out_infinite] bg-primary motion-reduce:w-full motion-reduce:animate-none" />
      </div>
    </>
  )
}
