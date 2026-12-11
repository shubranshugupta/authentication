import { screen } from '@testing-library/react'
import { addUser, logInBrowser } from './backend'
import { renderApp } from './render'

/** Renders the app at `path` for a logged-in Jane, once her account menu shows. */
export async function renderLoggedIn(path: string, user: Parameters<typeof addUser>[0] = {}) {
  addUser(user)
  logInBrowser()
  const view = renderApp(path)
  await screen.findByRole('button', { name: /^Account menu for/ })
  return view
}
