import { createContext, useContext } from 'react'
import type { ResolvedTheme, Theme } from './theme'

export type ThemeContextValue = {
  /** What the user chose. */
  theme: Theme
  /** What is shown: the choice, or the system's theme when the choice is "system". */
  resolvedTheme: ResolvedTheme
  setTheme: (theme: Theme) => void
}

export const ThemeContext = createContext<ThemeContextValue | null>(null)

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext)
  if (!value) throw new Error('useTheme must be used inside <ThemeProvider>')
  return value
}
