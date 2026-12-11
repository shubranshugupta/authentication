import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

/** Replaced by the real login page in step 2. */
export function LoginPlaceholder() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Log in</CardTitle>
        <CardDescription>Logging in arrives in step 2 of the plan.</CardDescription>
      </CardHeader>
    </Card>
  )
}
