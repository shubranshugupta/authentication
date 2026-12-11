import type { ReactNode } from 'react'
import { useDocumentTitle } from '@/lib/use-document-title'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'

type AuthCardProps = { title: ReactNode; description?: ReactNode; children?: ReactNode; footer?: ReactNode }

/** The card every page of AuthLayout is built from. */
export function AuthCard({ title, description, children, footer }: AuthCardProps) {
  useDocumentTitle(typeof title === 'string' ? title : null)
  return (
    <Card className="shadow-sm dark:shadow-none">
      <CardHeader>
        <CardTitle className="text-xl">
          <h1>{title}</h1>
        </CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      {children && <CardContent>{children}</CardContent>}
      {footer && <CardFooter className="justify-center text-sm text-muted-foreground">{footer}</CardFooter>}
    </Card>
  )
}
