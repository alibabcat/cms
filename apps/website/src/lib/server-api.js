import 'server-only'

// Server Components talk to the Express API directly (no relative-URL proxy
// available on the server), so they need the absolute origin.
const API_ORIGIN = process.env.API_ORIGIN || 'http://localhost:4635'

/**
 * Fetch JSON from the Express API during a server render.
 * Returns `null` on 404 / network failure so pages can decide between
 * notFound() and rendering an empty state.
 */
export async function serverGet(path, { revalidate = 60 } = {}) {
  try {
    const res = await fetch(`${API_ORIGIN}/api${path}`, {
      next: { revalidate },
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

export async function getSettings() {
  return (await serverGet('/settings', { revalidate: 300 })) || {}
}
