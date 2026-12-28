/** Admin pages ask as the signed-in admin, the way /admin and /admin/referrals do. */
export async function adminFetch<T>(path: string, init?: RequestInit): Promise<T> {
  let userId = ''
  try {
    userId = JSON.parse(localStorage.getItem('user') ?? '{}')?.id ?? ''
  } catch {
    // Not signed in: the server says so.
  }
  const response = await fetch(`${path}${path.includes('?') ? '&' : '?'}user_id=${encodeURIComponent(userId)}`, { cache: 'no-store', ...init })
  const body = await response.json().catch(() => null)
  if (!response.ok) throw new Error(body?.error || 'That didn’t load. Try again.')
  return body as T
}
