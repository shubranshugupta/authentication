import { ConstructionIcon } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { PageHeader } from './PageHeader'

/** Stands in for a page that a later step builds (frontend.md, section 8). */
export function ComingSoon({ title, step }: { title: string; step: number }) {
  return (
    <>
      <PageHeader title={title} />
      <Card>
        <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
          <ConstructionIcon className="size-6 text-muted-foreground" aria-hidden />
          <p className="font-medium">Not built yet</p>
          <p className="text-sm text-muted-foreground">This page arrives in step {step} of the plan.</p>
        </CardContent>
      </Card>
    </>
  )
}
