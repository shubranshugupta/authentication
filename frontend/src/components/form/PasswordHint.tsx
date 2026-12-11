import { CheckIcon, CircleIcon, XIcon } from 'lucide-react'
import { PASSWORD_MIN_CHARACTERS, passwordProblems } from '@/lib/forms/schemas'
import { cn } from '@/lib/utils'

/** The live hint under a new password. */
export function PasswordHint({ value }: { value: string }) {
  const { tooShort, tooLong } = passwordProblems(value)
  if (tooLong)
    return (
      <span className="inline-flex items-center gap-1.5 text-destructive">
        <XIcon className="size-3.5" aria-hidden /> Too long: at most 72 bytes
      </span>
    )
  const ok = !tooShort
  const Icon = ok ? CheckIcon : CircleIcon
  return (
    <span className={cn('inline-flex items-center gap-1.5', ok && 'text-emerald-600 dark:text-emerald-400')}>
      <Icon className="size-3.5" aria-hidden /> {PASSWORD_MIN_CHARACTERS} characters minimum
    </span>
  )
}
