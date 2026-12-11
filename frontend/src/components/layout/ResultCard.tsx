import { CircleCheckIcon, CircleXIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { AuthCard } from './AuthCard'

/** How a one-time action ended (a link from an email, a sign-in with Google), and what next. */
export function ResultCard({
  icon,
  title,
  text,
  children,
}: {
  icon: 'success' | 'error'
  title: string
  text: string
  children: ReactNode
}) {
  const Icon = icon === 'success' ? CircleCheckIcon : CircleXIcon
  return (
    <AuthCard title={title}>
      <div className="flex flex-col items-center gap-4 text-center">
        <Icon
          className={icon === 'success' ? 'size-10 text-emerald-600 dark:text-emerald-400' : 'size-10 text-destructive'}
          aria-hidden
        />
        <p className="text-sm text-muted-foreground">{text}</p>
        <div className="flex w-full flex-col gap-2">{children}</div>
      </div>
    </AuthCard>
  )
}
