import type { ReactNode } from 'react'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'

type SettingsCardProps = {
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
  footer?: ReactNode
  danger?: boolean
  className?: string
}

/** A section of an account page. */
export function SettingsCard({ title, description, children, footer, danger, className }: SettingsCardProps) {
  return (
    <Card className={cn('shadow-sm dark:shadow-none', danger && 'ring-destructive/40', className)}>
      <CardHeader>
        <CardTitle className={cn('text-base', danger && 'text-destructive')}>
          <h2>{title}</h2>
        </CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      {children && <CardContent>{children}</CardContent>}
      {footer && <CardFooter className="justify-end gap-2 border-t">{footer}</CardFooter>}
    </Card>
  )
}
