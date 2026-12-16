import { CopyIcon, DownloadIcon, TriangleAlertIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { appName, appSlug } from '@/lib/config'

type RecoveryCodesProps = {
  codes: string[]
  email: string
  onDone: () => void
}

/**
 * The recovery codes, shown the one time the backend sends them: it keeps only their
 * hashes. Copy and Download, then "I've saved them" to leave.
 */
export function RecoveryCodes({ codes, email, onDone }: RecoveryCodesProps) {
  const text = [
    `${appName()} recovery codes for ${email}`,
    'Each one logs you in once, instead of a code from your authenticator app.',
    '',
    ...codes,
    '',
  ].join('\n')

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success('Recovery codes copied.')
    } catch {
      toast.error('Couldn’t copy them. Download them, or write them down.')
    }
  }

  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${appSlug()}-recovery-codes.txt`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-4">
      <Alert>
        <TriangleAlertIcon aria-hidden />
        <AlertTitle>Save these recovery codes now</AlertTitle>
        <AlertDescription>
          If you lose your phone, each one logs you in once instead of a code from the app. They won’t be shown again.
        </AlertDescription>
      </Alert>
      <div className="rounded-lg border bg-muted/40 p-4">
        <ul aria-label="Recovery codes" className="mx-auto grid w-fit grid-cols-2 gap-x-10 gap-y-2 font-mono text-sm">
          {codes.map((code) => (
            <li key={code} className="select-all">
              {code}
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={() => void copy()}>
          <CopyIcon aria-hidden /> Copy
        </Button>
        <Button variant="outline" onClick={download}>
          <DownloadIcon aria-hidden /> Download
        </Button>
        <Button onClick={onDone}>I’ve saved them</Button>
      </div>
    </div>
  )
}
