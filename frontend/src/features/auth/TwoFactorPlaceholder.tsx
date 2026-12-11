import { AuthCard } from '@/components/layout/AuthCard'
import { TextLink } from '@/components/layout/TextLink'

/** Replaced by the real two-factor step in step 5. */
export function TwoFactorPlaceholder() {
  return (
    <AuthCard
      title="Two-factor authentication"
      description="This account uses two-factor authentication. Its login step arrives in step 5 of the plan."
      footer={<TextLink to="/login">Back to log in</TextLink>}
    />
  )
}
