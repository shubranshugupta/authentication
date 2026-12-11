import { useEffect } from 'react'

/**
 * "Sessions · AuthCore" in the tab. A screen reader announces the new title after a
 * client-side page change, and people with many tabs can tell them apart.
 */
export function useDocumentTitle(title: string | null | undefined) {
  useEffect(() => {
    document.title = title ? `${title} · AuthCore` : 'AuthCore'
  }, [title])
}
