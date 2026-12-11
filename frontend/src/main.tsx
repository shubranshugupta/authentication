import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { Toaster } from '@/components/ui/sonner'
import { ThemeProvider } from '@/lib/theme/ThemeProvider'
import './index.css'

const root = document.getElementById('root')
if (!root) throw new Error('index.html has no #root element')

createRoot(root).render(
  <StrictMode>
    <ThemeProvider>
      <main className="grid min-h-svh place-items-center">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold">AuthCore</h1>
          <ThemeToggle />
        </div>
      </main>
      <Toaster />
    </ThemeProvider>
  </StrictMode>,
)
