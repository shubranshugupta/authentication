import { useEffect } from 'react'
import { appName } from './config'

/**
 * "Sessions · AuthCore" in the tab, with the company's name (APP_NAME). A screen reader
 * announces the new title after a client-side page change, and people with many tabs can
 * tell them apart.
 */
export function useDocumentTitle(title: string | null | undefined) {
  useEffect(() => {
    document.title = title ? `${title} · ${appName()}` : appName()
  }, [title])
}
