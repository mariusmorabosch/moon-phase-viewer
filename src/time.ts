// Wall-clock time in a named time zone, using only Intl.
export interface Wall { y: number; m: number; d: number; h: number; min: number }
export const DAY = 86_400_000

const cache = new Map<string, Intl.DateTimeFormat>()
const fmt = (tz: string) => {
  let f = cache.get(tz)
  if (!f) cache.set(tz, f = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }))
  return f
}

export function wall(t: number, tz: string): Wall {
  const o: Record<string, number> = {}
  for (const x of fmt(tz).formatToParts(t)) o[x.type] = Number(x.value)
  return { y: o.year, m: o.month, d: o.day, h: o.hour, min: o.minute }
}

const asUtc = (w: Wall) => Date.UTC(w.y, w.m - 1, w.d, w.h, w.min)

/** The moment when clocks in `tz` show `w`. In a skipped hour, the moment just after the jump. */
export function fromWall(w: Wall, tz: string): number {
  const want = asUtc(w)
  let t = want
  for (let i = 0; i < 3; i++) t += want - asUtc(wall(t, tz))
  return t
}

/** Local midnight at the start of the day that holds `t`, and at the start of the next. */
export function dayBounds(t: number, tz: string): [number, number] {
  const w = { ...wall(t, tz), h: 0, min: 0 }
  const start = fromWall(w, tz)
  const n = wall(start + 36 * 3_600_000, tz)
  return [start, fromWall({ ...n, h: 0, min: 0 }, tz)]
}

const two = (n: number) => String(n).padStart(2, '0')
export const clock = (t: number, tz: string) => { const w = wall(t, tz); return `${two(w.h)}:${two(w.min)}` }
export const isoDate = (t: number, tz: string) => { const w = wall(t, tz); return `${w.y}-${two(w.m)}-${two(w.d)}` }
export const niceDate = (t: number, tz: string, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) =>
  new Intl.DateTimeFormat('en-GB', { ...o, timeZone: tz }).format(t)
