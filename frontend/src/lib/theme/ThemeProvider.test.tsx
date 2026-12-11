import { act, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp } from '@/test/render'
import { setSystemDark } from '@/test/setup'

const html = document.documentElement

async function chooseTheme(user: ReturnType<typeof renderApp>['user'], name: 'Light' | 'Dark' | 'System') {
  await user.click(screen.getByRole('button', { name: /^Theme:/ }))
  await user.click(await screen.findByRole('menuitemradio', { name }))
}

describe('theme', () => {
  it('follows the system theme by default', () => {
    setSystemDark(true)
    renderApp('/login')
    expect(html).toHaveClass('dark')
    expect(html.style.colorScheme).toBe('dark')
    expect(screen.getByRole('button', { name: 'Theme: System' })).toBeInTheDocument()
  })

  it('applies and saves the chosen theme', async () => {
    const { user } = renderApp('/login')
    expect(html).not.toHaveClass('dark')

    await chooseTheme(user, 'Dark')
    expect(html).toHaveClass('dark')
    expect(html.style.colorScheme).toBe('dark')
    expect(localStorage.getItem('theme')).toBe('dark')

    await chooseTheme(user, 'Light')
    expect(html).not.toHaveClass('dark')
    expect(localStorage.getItem('theme')).toBe('light')
  })

  it('uses the saved theme on the next visit', () => {
    localStorage.setItem('theme', 'dark')
    renderApp('/login')
    expect(html).toHaveClass('dark')
    expect(screen.getByRole('button', { name: 'Theme: Dark' })).toBeInTheDocument()
  })

  it('reacts to system changes only while the choice is System', async () => {
    const { user } = renderApp('/login')
    act(() => setSystemDark(true))
    expect(html).toHaveClass('dark')

    await chooseTheme(user, 'Light')
    act(() => setSystemDark(true))
    expect(html).not.toHaveClass('dark')
  })

  it('ignores a stored value it does not know', () => {
    localStorage.setItem('theme', 'purple')
    renderApp('/login')
    expect(screen.getByRole('button', { name: 'Theme: System' })).toBeInTheDocument()
  })
})
