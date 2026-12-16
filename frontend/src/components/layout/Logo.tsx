import { ShieldCheckIcon } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { appName, logoUrl } from '@/lib/config'
import { cn } from '@/lib/utils'

/** The company's logo (LOGO_URL) and name (APP_NAME); AuthCore's shield without a logo. */
export function Logo({ className }: { className?: string }) {
  const [logo, setLogo] = useState(logoUrl)
  return (
    <Link
      to="/"
      className={cn(
        'inline-flex items-center gap-2 rounded-md font-semibold tracking-tight outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
        className,
      )}
    >
      {logo ? (
        // The name next to it says what it is: the image itself is decoration.
        <img src={logo} alt="" className="size-8 rounded-lg object-contain" onError={() => setLogo(null)} />
      ) : (
        <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
          <ShieldCheckIcon className="size-5" aria-hidden />
        </span>
      )}
      {appName()}
    </Link>
  )
}
