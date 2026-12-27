/** The time zone a browser sent, or UTC when it isn't one. Safe to hand to Postgres' AT TIME ZONE. */
export function timeZoneOf(value: unknown): string {
  const tz = typeof value === 'string' ? value.trim() : ''
  if (!tz || tz.length > 64 || !/^[A-Za-z0-9_+\-/]+$/.test(tz)) return 'UTC'
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz })
    return tz
  } catch {
    return 'UTC'
  }
}

export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}
