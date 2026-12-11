// Tells the app's other tabs about a logout, so they clear their state at once instead of
// at their next request. One channel object per tab: a BroadcastChannel never receives
// its own messages, but other objects in the same tab would.

type AuthMessage = { type: 'logout' }

let channel: BroadcastChannel | null = null

function getChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null
  channel ??= new BroadcastChannel('auth')
  return channel
}

export function announceLogout(): void {
  getChannel()?.postMessage({ type: 'logout' } satisfies AuthMessage)
}

export function onOtherTabLogout(handler: () => void): () => void {
  const ch = getChannel()
  if (!ch) return () => {}
  const listener = (event: MessageEvent<AuthMessage>) => {
    if (event.data?.type === 'logout') handler()
  }
  ch.addEventListener('message', listener)
  return () => ch.removeEventListener('message', listener)
}
