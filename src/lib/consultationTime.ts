function localParts(date: Date, timeZone: string): number[] {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return [values.year, values.month, values.day, values.hour, values.minute].map(Number)
}

function asUtc(parts: number[]): number {
  const [year, month, day, hour, minute] = parts
  return Date.UTC(year, month - 1, day, hour, minute)
}

/** Convert a wall-clock input in the policy zone, rejecting gaps and ambiguous times. */
export function consultationLocalToIso(value: string, timeZone: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value)
  if (!match) return null
  const parts = match.slice(1).map(Number)
  if (parts[0] < 1000) return null
  const wall = asUtc(parts)
  const utc = new Date(wall)
  if ([utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate(), utc.getUTCHours(), utc.getUTCMinutes()].join() !== parts.join()) return null
  try {
    const candidates = new Set<number>()
    for (const delta of [-86_400_000, 0, 86_400_000]) {
      const sample = wall + delta
      const offset = asUtc(localParts(new Date(sample), timeZone)) - sample
      const candidate = wall - offset
      if (asUtc(localParts(new Date(candidate), timeZone)) === wall) candidates.add(candidate)
    }
    return candidates.size === 1 ? new Date([...candidates][0]).toISOString() : null
  } catch { return null }
}

export function formatConsultationTime(value: string, timeZone?: string | null): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Time unavailable'
  const zone = timeZone || 'Asia/Karachi'
  try {
    return `${new Intl.DateTimeFormat('en-GB', { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' }).format(date)} · ${zone}`
  } catch { return `${date.toISOString()} · UTC` }
}
