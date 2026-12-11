import type { ReactNode } from 'react'
import { useDocumentTitle } from '@/lib/use-document-title'

export function PageHeader({ title, description }: { title: string; description?: ReactNode }) {
  useDocumentTitle(title)
  return (
    <div className="mb-6 space-y-1">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
    </div>
  )
}
