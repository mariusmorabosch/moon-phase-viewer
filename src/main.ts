import { Color } from 'three'
import dayUrl from './assets/earth-day.jpg'
import nightUrl from './assets/earth-night.jpg'
import moonUrl from './assets/moon.jpg'
import reliefUrl from './assets/moon-relief.jpg'
import { eclipse, horizon, litFraction, nextPhase, night, pass, phaseAngle, phaseName, riseSet, sky, type Pass, type Sky } from './astro.ts'
import { loadMap } from './bodies.ts'
import { OrbitView } from './orbitView.ts'
import { PathView } from './pathView.ts'
import { places, type Place } from './places.ts'
import { SkyView } from './skyView.ts'
import { DAY, clock, dayBounds, fromWall, isoDate, niceDate, wall, type Wall } from './time.ts'

const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E
const input = (id: string) => $<HTMLInputElement>(id)
const still = matchMedia('(prefers-reduced-motion: reduce)')
const FIRST = Date.UTC(1900, 0, 2), LAST = Date.UTC(2100, 11, 30)

interface Saved { place: string; lat: number; lon: number; t?: number; scale?: boolean }
let t = Date.now()
let place: Place = places[0]
let custom: Place = { id: 'custom', name: 'your coordinates', lat: 41.3874, lon: 2.1686, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }
let playing = false
let cycling = false // the cycle slider is being dragged
const fast = () => playing && Number($<HTMLSelectElement>('speed').value) >= 86_400
let dirty = true
let orbit: OrbitView | undefined, eye: SkyView | undefined

// ---- Sky colour, from the Sun's altitude ----
const SKY: [number, string][] = [[-18, '#0b0f18'], [-12, '#13203a'], [-6, '#2a4468'], [0, '#4a6f98'], [8, '#3a76ad']]
const NIGHT = new Color(SKY[0][1]) // the close-up's background, also --sky in index.html
function skyColor(alt: number): Color {
  const i = SKY.findIndex(s => alt < s[0])
  if (i === 0) return new Color(SKY[0][1])
  if (i < 0) return new Color(SKY[SKY.length - 1][1])
  const [a, ca] = SKY[i - 1], [b, cb] = SKY[i]
  return new Color(ca).lerp(new Color(cb), (alt - a) / (b - a))
}

// ---- Small phase icon ----
/** The inside of a 24 by 24 drawing. */
function icon(angle: number, south: boolean): string {
  const lit = (1 - Math.cos(angle * Math.PI / 180)) / 2, waxing = angle < 180
  const rx = Math.abs(1 - 2 * lit) * 10
  // Bright limb on the right while waxing, then back along the terminator.
  const d = `M12 2A10 10 0 0 1 12 22A${rx.toFixed(2)} 10 0 0 ${lit > 0.5 ? 1 : 0} 12 2Z`
  const flip = waxing === south ? ' transform="matrix(-1 0 0 1 24 0)"' : ''
  return `<circle cx="12" cy="12" r="10.5" fill="#3b382f"/><path d="${d}" fill="#fbf8ee"${flip}/>`
}

// ---- Day chart: the Moon's height from midnight to midnight, under a strip of day and night ----
let dayStart = 0, dayEnd = 0, dayKey = '', dayNote = ''
const dayBox = $('day')
const STRIP = 26, TOP = 42, LEVEL = 122, FLOOR = 152
const heightY = (alt: number) => LEVEL - alt / 90 * (LEVEL - TOP)
const LIGHT = [['Night', '#2b3350', '#fff'], ['', '#7d86a3', '#fff'], ['Day', '#f2d98c', '#1a1917']]
function drawDay() {
  const W = dayBox.clientWidth, H = dayBox.clientHeight
  const key = [place.lat, place.lon, place.tz, isoDate(t, place.tz), W].join()
  if (key !== dayKey && W) {
    dayKey = key
    ;[dayStart, dayEnd] = dayBounds(t, place.tz)
    const n = 144, x = (i: number) => i / n * W, xt = (at: number) => (at - dayStart) / (dayEnd - dayStart) * W
    const row = (b: 'Moon' | 'Sun', off = 0) => Array.from({ length: n + 1 }, (_, i) => horizon(b, dayStart + (dayEnd - dayStart) * (i + off) / n, place.lat, place.lon).alt)
    const moon = row('Moon'), light = row('Sun', 0.5).slice(0, n).map(a => a > -0.8 ? 2 : a > -12 ? 1 : 0)
    let strip = ''
    for (let i = 0, j = 0; i < n; i = j) {
      while (j < n && light[j] === light[i]) j++
      const [name, fill, ink] = LIGHT[light[i]], w = x(j) - x(i)
      strip += `<rect x="${x(i)}" width="${w + 0.5}" height="${STRIP}" fill="${fill}"/>`
      if (name && w > 48) strip += `<text x="${x(i) + w / 2}" y="18" text-anchor="middle" style="fill:${ink}">${name}</text>`
    }
    const line = 'M' + moon.map((a, i) => `${x(i).toFixed(1)} ${heightY(a).toFixed(1)}`).join('L')
    const step = W < 520 ? 6 : 3
    let hours = ''
    for (let h = step; h < 24; h += step) hours += `<text class="dim" x="${xt(fromWall({ ...wall(t, place.tz), h, min: 0 }, place.tz))}" y="${H - 9}" text-anchor="middle">${h}:00</text>`
    const inDay = (d: 1 | -1) => { const e = riseSet(d, dayStart, place.lat, place.lon); return e !== null && e < dayEnd ? e : null }
    const events = ([[inDay(1), 'Rises'], [inDay(-1), 'Sets']] as [number | null, string][]).filter((e): e is [number, string] => e[0] !== null)
    const marks = events.map(([at, s]) => `<circle cx="${xt(at)}" cy="${LEVEL}" r="4" fill="#fff"/><text x="${Math.min(Math.max(xt(at), 42), W - 42)}" y="${LEVEL + 21}" text-anchor="middle">${s} ${clock(at, place.tz)}</text>`).join('')
    // Name the stretches when the Moon is down.
    let gaps = ''
    for (let i = 0, j = 0; i <= n; i = j) {
      while (j <= n && (moon[j] < 0) === (moon[i] < 0)) j++
      const a = x(i), b = x(Math.min(j, n))
      if (moon[i] >= 0) continue
      gaps += `<rect x="${a}" y="${STRIP}" width="${b - a}" height="${FLOOR - STRIP}" fill="url(#hatch)"/>`
      if (b - a > 92) gaps += `<text class="dim" x="${(a + b) / 2}" y="${(STRIP + LEVEL) / 2 + 5}" text-anchor="middle">Not visible</text>`
    }
    dayBox.innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">
      <defs><pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.5" height="8" fill="#4a463b"/></pattern><clipPath id="up"><rect y="${STRIP}" width="${W}" height="${LEVEL - STRIP}"/></clipPath><clipPath id="down"><rect y="${LEVEL}" width="${W}" height="${FLOOR - LEVEL}"/></clipPath></defs>
      ${strip}${gaps}
      <path d="${line}L${W} ${LEVEL}L0 ${LEVEL}Z" fill="#fff" opacity=".16" clip-path="url(#up)"/>
      <path d="${line}" fill="none" stroke="#fff" stroke-width="3" clip-path="url(#up)"/>
      <path d="${line}" fill="none" stroke="#8f8a7c" stroke-width="1.5" stroke-dasharray="3 5" clip-path="url(#down)"/>
      <line x2="${W}" y1="${LEVEL}" y2="${LEVEL}" stroke="#b9b4a6"/>
      ${marks}${hours}
      <g id="mark"><line id="nowLine" y1="${STRIP}" y2="${FLOOR}" stroke="#ff6a4d" stroke-width="2"/><circle id="nowDot" r="7" fill="#ff6a4d" stroke="#fff" stroke-width="2"/></g></svg>`
const q = nightOf(wall(t, place.tz)), span = ([a, b]: [number, number]) => `${clock(a, place.tz)} to ${clock(b, place.tz)}`
    dayNote = !q ? 'No night here: the Sun does not set'
      : !q.up.length ? `Tonight the Moon is not visible at all (dark ${span([q.dusk, q.dawn])})`
      : `Tonight the Moon is up ${q.up.map(span).join(' and ')}`
  }
  if (!W) return
  const px = String((t - dayStart) / (dayEnd - dayStart) * W)
  for (const a of ['x1', 'x2']) document.getElementById('nowLine')?.setAttribute(a, px)
  const dot = document.getElementById('nowDot')
  dot?.setAttribute('cx', px)
  dot?.setAttribute('cy', String(Math.min(FLOOR - 4, heightY(horizon('Moon', t, place.lat, place.lon).alt))))
  const w = wall(t, place.tz)
  dayBox.setAttribute('aria-valuenow', String(w.h * 60 + w.min))
  dayBox.setAttribute('aria-valuetext', clock(t, place.tz))
}

// ---- Path across the sky ----
const pathView = new PathView($<HTMLCanvasElement>('path'))
let trip: Pass | null = null, tripFrom = NaN, tripTo = NaN, tripKey = ''
let stale = true
const wind = (az: number) => WINDS[Math.round(az / 45) % 8]
function findTrip() {
  const key = [place.lat, place.lon].join()
  if (key === tripKey && t >= tripFrom && t <= tripTo) return
  tripKey = key
  trip = pass(t, place.lat, place.lon)
  tripFrom = trip ? Math.min(t, trip.start) : t - DAY / 4
  tripTo = trip ? trip.end : t + DAY / 4
}
function drawPath(s: Sky) {
  const at = shownT, now = { t: at, ...horizon('Moon', at, place.lat, place.lon) }, sun = horizon('Sun', at, place.lat, place.lon)
  const gap = s.moon.clone().sub(s.observer).angleTo(s.sun.clone().sub(s.observer)) * 180 / Math.PI
  pathView.draw({ pass: trip, now, sun, gap, sky: `#${skyColor(sun.alt).getHexString()}`, dark: Math.min(1, Math.max(0, (-sun.alt - 6) / 10)), hour: x => wall(x, place.tz), height: !playing && !cycling,
    message: now.alt > -0.3 ? '' : trip?.bounded ? `Moon not visible now. It rises at ${clock(trip.start, place.tz)}${isoDate(trip.start, place.tz) === isoDate(at, place.tz) ? '' : ` on ${niceDate(trip.start, place.tz)}`}` : 'Moon not visible now' },
    eye && eye.radius ? { canvas: eye.canvas, radius: eye.radius, turn: eye.turnLeft } : null)
  $('pathTitle').textContent = `Looking ${pathView.facing} from ${place.name}`
  const day = (x: number) => ` on ${niceDate(x, place.tz)}`
  $('pathNote').textContent = !trip ? 'The Moon stays below the horizon for the next two days.'
    : !trip.bounded ? `The Moon is up all day, highest at ${Math.round(trip.top.alt)}° in the ${wind(trip.top.az)}.`
    : `Rises ${clock(trip.start, place.tz)}${day(trip.start)} in the ${wind(trip.points[0].az)}, highest ${Math.round(trip.top.alt)}° at ${clock(trip.top.t, place.tz)}, sets ${clock(trip.end, place.tz)}${isoDate(trip.end, place.tz) === isoDate(trip.start, place.tz) ? '' : day(trip.end)} in the ${wind(trip.points[trip.points.length - 1].az)}.`
}

const nightOf = (w: Wall) => {
  const noon = fromWall({ ...w, h: 12, min: 0 }, place.tz)
  return night(noon, fromWall({ ...wall(noon + DAY, place.tz), h: 12, min: 0 }, place.tz), place.lat, place.lon)
}

// ---- Cycle slider: one new Moon to the next, with the current Moon as the handle ----
const cycleBox = $('cycle')
let cycleStart = 0, cycleEnd = 0, cycleKey = ''
function drawCycle(clockT: number) {
  if (!cycling && !(t >= cycleStart && t < cycleEnd)) {
    cycleStart = nextPhase(0, t - 31 * DAY)
    for (;;) { cycleEnd = nextPhase(0, cycleStart + DAY); if (cycleEnd > t) break; cycleStart = cycleEnd }
  }
  const W = cycleBox.clientWidth, H = cycleBox.clientHeight, south = place.lat < 0, key = [cycleStart, W, south, place.tz].join()
  if (!W) return
  if (key !== cycleKey) {
    cycleKey = key
    const n = Math.max(7, Math.floor(W / 46)), pad = 30
    const small = Array.from({ length: n + 1 }, (_, i) => {
      const x = pad + (W - 2 * pad) * i / n
      return `<g transform="translate(${x - 10} ${H / 2 - 10}) scale(.833)" opacity=".75">${icon(phaseAngle(cycleStart + (cycleEnd - cycleStart) * i / n), south)}</g>`
    }).join('')
    cycleBox.innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${small}<g id="handle"><circle r="25" fill="#ff6a4d"/><circle r="22" fill="#1a1917"/><g id="handleMoon" transform="translate(-21 -21) scale(1.75)"></g></g></svg>`
    const at = [[0, cycleStart], ...[90, 180, 270].map(a => [a, nextPhase(a, cycleStart)]), [360, cycleEnd]]
    const name = ['New Moon', 'First quarter', 'Full Moon', 'Last quarter', 'New Moon']
    $('next').innerHTML = at.map(([, x], i) => `<button type="button" data-t="${x}" title="${clock(x, place.tz)}" style="left:${((pad + (x - cycleStart) / (cycleEnd - cycleStart) * (W - 2 * pad)) / W * 100).toFixed(2)}%"><b>${name[i].replace(' Moon', '<span class="wide"> Moon</span>')}</b>${niceDate(x, place.tz)}</button>`).join('')
    $('cycleName').textContent = `Moon cycle: ${niceDate(cycleStart, place.tz)} to ${niceDate(cycleEnd, place.tz)}`
  }
  const f = Math.min(1, Math.max(0, (t - cycleStart) / (cycleEnd - cycleStart))), angle = phaseAngle(t)
  document.getElementById('handle')?.setAttribute('transform', `translate(${30 + f * (W - 60)} ${H / 2})`)
  const moon = document.getElementById('handleMoon')
  if (moon) moon.innerHTML = icon(angle, south)
  cycleBox.setAttribute('aria-valuenow', String(Math.round(f * 100)))
  cycleBox.setAttribute('aria-valuetext', `${phaseName(angle)}, ${niceDate(clockT, place.tz)}`)
}

// ---- Calendar: whole months of phases, with the shown day outlined ----
const calBox = $('months')
const MAIN = [[0, 'New Moon'], [90, 'First quarter'], [180, 'Full Moon'], [270, 'Last quarter']] as const
const MONTH0 = 1900 * 12, MONTH1 = 2100 * 12 + 11 // months counted from year 0
let calFrom = 0, calDay = '', calKey = '', calZone = '', calFocus = false
const calMain = new Map<string, string>() // days with a main phase, and what to say about them
const calCount = () => calBox.clientWidth >= 1000 ? 3 : calBox.clientWidth >= 620 ? 2 : 1
const showMonth = (m: number) => { calFrom = Math.max(MONTH0, Math.min(MONTH1 - calCount() + 1, m)) }
function drawCalendar(clockT: number) {
  const n = calCount(), day = isoDate(clockT, place.tz), [y, mo] = day.split('-').map(Number), month = y * 12 + mo - 1
  if (!calBox.clientWidth) return
  // Follow the shown day, but while time plays leave a month someone is browsing until the next month begins.
  if ((playing ? day.slice(0, 7) !== calDay.slice(0, 7) : day !== calDay) && (month < calFrom || month >= calFrom + n)) showMonth(month)
  showMonth(calFrom)
  const today = isoDate(Date.now(), place.tz), south = place.lat < 0, key = [calFrom, n, place.tz, south, today].join()
  const redrawn = key !== calKey
  if (redrawn) {
    calKey = key
    const noon = (m: number) => fromWall({ y: Math.floor(m / 12), m: m % 12 + 1, d: 1, h: 12, min: 0 }, place.tz)
    const start = noon(calFrom) - DAY / 2, end = noon(calFrom + n) - DAY / 2, main = new Map<string, typeof MAIN[number]>()
    if (calZone !== place.tz) { calMain.clear(); calZone = place.tz }
    for (const p of MAIN) for (let x = nextPhase(p[0], start - DAY); x < end + DAY; x = nextPhase(p[0], x + DAY)) {
      main.set(isoDate(x, place.tz), p)
      calMain.set(isoDate(x, place.tz), `${p[1]} at ${clock(x, place.tz)}`)
    }
    calBox.style.gridTemplateColumns = `repeat(${n},minmax(0,1fr))`
    calBox.innerHTML = Array.from({ length: n }, (_, i) => {
      const m = calFrom + i, yy = Math.floor(m / 12), mm = m % 12, first = noon(m)
      const title = niceDate(first, place.tz, { month: 'long', year: 'numeric' })
      const cells = Array.from({ length: new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate() }, (_, d) => {
        const iso = `${yy}-${String(mm + 1).padStart(2, '0')}-${String(d + 1).padStart(2, '0')}`, p = main.get(iso), angle = p ? p[0] : phaseAngle(first + d * DAY)
        const column = d ? '' : ` style="grid-column:${(new Date(Date.UTC(yy, mm, 1)).getUTCDay() + 6) % 7 + 1}"`
        return `<button type="button" tabindex="-1" data-day="${iso}" class="${p ? 'main' : ''}${iso === today ? ' today' : ''}" aria-label="${d + 1} ${title}, ${calMain.get(iso) ?? phaseName(angle)}"${column}><span>${d + 1}</span><svg viewBox="0 0 24 24" aria-hidden="true">${icon(angle, south)}</svg></button>`
      }).join('')
      return `<div class="month"><h3>${title}</h3><div class="week" aria-hidden="true">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(w => `<span>${w}</span>`).join('')}</div><div class="days">${cells}</div></div>`
    }).join('')
  }
  if (redrawn || day !== calDay) {
    calBox.querySelector('[aria-current]')?.removeAttribute('aria-current')
    calBox.querySelector('[tabindex="0"]')?.setAttribute('tabindex', '-1')
    const on = calBox.querySelector<HTMLElement>(`[data-day="${day}"]`)
    on?.setAttribute('aria-current', 'date')
    ;(on ?? calBox.querySelector('button'))?.setAttribute('tabindex', '0') // one stop for the Tab key, then arrows
    if (calFocus) on?.focus()
  }
  calFocus = false
  calDay = day
  $('calNote').textContent = `${niceDate(clockT, place.tz, { weekday: 'short', day: 'numeric', month: 'long' })}: ${calMain.get(day) ?? `${phaseName(phaseAngle(clockT))}, ${Math.round(litFraction(clockT) * 100)}% lit`}`
}

// ---- Everything that depends on the time or place ----
const WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']
let current: Sky | undefined
let shownT = t // the moment the daily views show
let refresh = true // redraw the daily views even while they are held

// At a day per second or more, anything that repeats daily would flash by. So the clock time is held:
// the date moves on, the Earth keeps one side to the Sun, and the daily views wait until play stops.
let anchor: { h: number; min: number } | null = null
function sameClock(): number {
  if (!anchor) return t
  const near = [-DAY, 0, DAY].map(d => fromWall({ ...wall(t + d, place.tz), ...anchor! }, place.tz))
    .filter(x => !cycling || (x >= cycleStart && x < cycleEnd)) // letting go near an end must not jump to the next cycle
  return near.reduce((a, b) => Math.abs(b - t) < Math.abs(a - t) ? b : a)
}
function settle() {
  if (fast() || cycling) { if (!anchor) { const { h, min } = wall(t, place.tz); anchor = { h, min } } }
  else if (anchor) { t = sameClock(); anchor = null; refresh = true; update() }
  dirty = true
}
function update() {
  // Playing fast, the daily views wait. Dragging the cycle, they step from day to day at the same clock time.
  const waiting = fast(), held = waiting || cycling, clockT = sameClock()
  const ground = held ? sky(clockT, place.lat, place.lon) : null
  const live = sky(t, place.lat, place.lon), s = ground ? { ...live, zenith: ground.zenith, observer: ground.observer } : live, lit = litFraction(t)
  const m = horizon('Moon', clockT, place.lat, place.lon), sunAlt = horizon('Sun', clockT, place.lat, place.lon).alt
  orbit?.set(t, s, ground ?? s)
  eye?.set(s, NIGHT, lit, place.lat < 0, held)
  $('phase').textContent = (held ? null : eclipse(s)) ?? phaseName(phaseAngle(t))
  $('lit').textContent = `${Math.round(lit * 100)}% lit, ${(Math.round(s.moon.length() / 1000) * 1000).toLocaleString('en-GB')} km away`
  const solar = !held && eclipse(s)?.includes('solar'), gap = s.moon.clone().sub(s.observer).angleTo(s.sun.clone().sub(s.observer)) * 180 / Math.PI
  const isUp = m.alt > -0.3, glare = gap < (sunAlt > -0.8 ? 25 : 7) // rough limits for the naked eye
  let status = '\u00a0', where = '\u00a0'
  if (!waiting) {
    where = `${Math.max(0, Math.round(m.alt))}° above the horizon, looking ${wind(m.az)}`
    if (!isUp) {
      const rise = playing || cycling ? null : riseSet(1, t, place.lat, place.lon, 30)
      status = 'Not visible now'
      where = rise === null ? 'Below the horizon' : `Below the horizon until ${clock(rise, place.tz)}${isoDate(rise, place.tz) === isoDate(t, place.tz) ? '' : ` on ${niceDate(rise, place.tz)}`}`
    } else if (solar) status = 'Visible with eclipse glasses'
    else if (glare) { status = 'Not visible now'; where = `Up in the ${wind(m.az)}, but lost in the Sun's glare` }
    else status = sunAlt > -0.8 ? 'Visible in daylight' : 'Visible now'
  }
  $('status').textContent = status
  $('where').textContent = where
  $('sky').classList.toggle('down', status === 'Not visible now')
  const set = (id: string, v: string) => { if (document.activeElement !== $(id) || playing) input(id).value = v }
  set('date', isoDate(clockT, place.tz)); set('time', clock(clockT, place.tz))
  if (!waiting || refresh) {
    refresh = false
    const real = t
    t = shownT = clockT
    findTrip(); drawDay()
    t = real
    current = ground ?? s
    stale = true
  }
  drawCycle(clockT)
  drawCalendar(clockT)
  $('dayName').textContent = niceDate(clockT, place.tz, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  $('rise').textContent = waiting ? 'Waiting while the days fly by' : dayNote
  document.body.classList.toggle('held', waiting)
  if (waiting) $('pathNote').textContent = 'Waiting while the days fly by. Pause to see the path for that day.'
}
function go(next: number) { t = Math.min(LAST, Math.max(FIRST, next)); dirty = true }

function setPlace(p: Place) {
  place = p
  $('coords').hidden = p.id !== 'custom'
  $<HTMLSelectElement>('place').value = p.id
  $('title').textContent = `Moon over ${p.name}`
  refresh = true
  $('l-place').textContent = p.id === 'custom' ? 'You' : p.name
  dirty = true
  try { localStorage.setItem('moon-place', JSON.stringify({ place: p.id, lat: custom.lat, lon: custom.lon })) } catch { /* storage is optional */ }
}
function setPlaying(on: boolean) {
  playing = on
  document.body.classList.toggle('playing', on)
  $('play').textContent = on ? 'Pause' : 'Play'
  settle()
}
function setScale(on: boolean, instant = still.matches) {
  input('scale').checked = on
  orbit?.setTrueScale(on, instant)
  $('note').innerHTML = on
    ? 'The Moon is about 60 Earth radii away. Zoom in to find the Earth.<span class="more"> The Sun is far off to the left, 390 times farther.</span>'
    : 'Drag to turn, pinch or scroll to zoom.<span class="more"> Distances and the Sun are shrunk to fit. The orange line appears while the Moon is above the horizon.</span>'
}

// ---- Controls ----
$('place').innerHTML = places.map(p => `<option value="${p.id}">${p.name}</option>`).join('') + '<option value="custom">Other coordinates…</option>'
$('place').addEventListener('change', e => {
  const id = (e.target as HTMLSelectElement).value
  if (id === 'custom') { custom = { ...custom, lat: place.lat, lon: place.lon }; input('lat').value = String(custom.lat); input('lon').value = String(custom.lon) }
  setPlace(places.find(p => p.id === id) ?? custom)
})
for (const id of ['lat', 'lon']) $(id).addEventListener('input', () => {
  if (!input('lat').value || !input('lon').value || !input('lat').validity.valid || !input('lon').validity.valid) return
  // The poles have no compass directions, so stop just short of them.
  custom = { ...custom, lat: Math.max(-89.9, Math.min(89.9, input('lat').valueAsNumber)), lon: input('lon').valueAsNumber }
  setPlace(custom)
})
const typed = () => {
  if (!input('date').validity.valid || !input('time').validity.valid) return
  const [y, m, d] = input('date').value.split('-').map(Number), [h, min] = input('time').value.split(':').map(Number)
  setPlaying(false)
  go(fromWall({ y, m, d, h, min }, place.tz))
}
$('date').addEventListener('input', typed)
$('time').addEventListener('input', typed)
$('now').addEventListener('click', () => { setPlaying(false); go(Date.now()) })
$('midnight').addEventListener('click', () => { setPlaying(false); go(dayBounds(t, place.tz)[0]) }) // the shown date stays
$('speed').addEventListener('change', settle)
$('play').addEventListener('click', () => setPlaying(!playing))
$('scale').addEventListener('change', () => setScale(input('scale').checked))
$('next').addEventListener('click', e => {
  const b = (e.target as Element).closest('button')
  if (b) { setPlaying(false); go(Number(b.dataset.t)) }
})
/**
 * Drag or tap to set the time. Ignored while time plays, so scrolling past cannot stop it.
 * A finger must move sideways or lift in place first, so a scroll that starts here changes nothing.
 */
function scrubber(el: HTMLElement, move: (e: PointerEvent) => void, done = () => {}) {
  let from: { x: number; y: number } | null = null, active = false
  el.addEventListener('pointerdown', e => {
    if (playing || !e.isPrimary) return
    // A focused date or time field is left alone while someone types, so release it before dragging.
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
    from = { x: e.clientX, y: e.clientY }
    active = e.pointerType === 'mouse'
    el.setPointerCapture(e.pointerId)
    if (active) move(e)
  })
  el.addEventListener('pointermove', e => {
    if (!from || playing) return
    if (!active && Math.abs(e.clientX - from.x) > 8 && Math.abs(e.clientX - from.x) > Math.abs(e.clientY - from.y)) active = true
    if (active) move(e)
  })
  el.addEventListener('pointerup', e => {
    if (from && !active && !playing && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 8) move(e)
    if (from) done()
    from = null
  })
  el.addEventListener('pointercancel', () => { if (from) done(); from = null })
}
const scrub = (e: PointerEvent) => {
  const r = dayBox.getBoundingClientRect()
  go(dayStart + Math.min(0.9999, Math.max(0, (e.clientX - r.left) / r.width)) * (dayEnd - dayStart))
}
scrubber(dayBox, scrub)
scrubber(cycleBox, e => {
  const r = cycleBox.getBoundingClientRect(), f = Math.min(1, Math.max(0, (e.clientX - r.left - 30) / (r.width - 60)))
  cycling = true
  settle()
  go(Math.min(cycleEnd - 1000, cycleStart + f * (cycleEnd - cycleStart)))
}, () => {
  if (!cycling) return
  t = sameClock() // while the cycle's ends still apply
  cycling = false
  settle()
})
const days = (n: number) => { setPlaying(false); const { h, min } = wall(t, place.tz); go(fromWall({ ...wall(t + n * DAY, place.tz), h, min }, place.tz)) }
cycleBox.addEventListener('keydown', e => {
  const n = ({ ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 7, PageDown: -7 } as Record<string, number>)[e.key]
  if (!n) return
  e.preventDefault()
  days(n)
})
$('cycleBack').addEventListener('click', () => days(-29.53))
$('cycleOn').addEventListener('click', () => days(29.53))
dayBox.addEventListener('keydown', e => {
  const min = ({ ArrowRight: 10, ArrowUp: 10, ArrowLeft: -10, ArrowDown: -10, PageUp: 60, PageDown: -60 } as Record<string, number>)[e.key]
  if (e.key === 'Home') go(dayStart)
  else if (e.key === 'End') go(dayEnd - 60_000)
  else if (min) go(t + min * 60_000)
  else return
  e.preventDefault(); setPlaying(false)
})
calBox.addEventListener('click', e => {
  const b = (e.target as Element).closest<HTMLElement>('[data-day]')
  if (!b) return
  const { h, min } = wall(sameClock(), place.tz), [y, m, d] = b.dataset.day!.split('-').map(Number)
  setPlaying(false)
  go(fromWall({ y, m, d, h, min }, place.tz))
})
calBox.addEventListener('keydown', e => {
  const n = ({ ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 } as Record<string, number>)[e.key]
  if (!n) return
  e.preventDefault()
  calFocus = true
  days(n)
})
$('calBack').addEventListener('click', () => { showMonth(calFrom - 1); dirty = true })
$('calOn').addEventListener('click', () => { showMonth(calFrom + 1); dirty = true })
const pathBox = $('path')
const follow = (e: PointerEvent) => { if (trip) { const r = pathBox.getBoundingClientRect(); go(Math.min(trip.end - 1000, Math.max(trip.start + 1000, pathView.nearest(trip, e.clientX - r.left, e.clientY - r.top)))) } }
scrubber(pathBox, follow)
const resized = new ResizeObserver(() => { dirty = true })
resized.observe(dayBox); resized.observe(cycleBox); resized.observe(pathBox); resized.observe(calBox)
document.fonts?.ready.then(() => { dirty = true })

// ---- Start ----
type Hot = { snapshot(f: () => Saved): void; ready?(f: (d: Partial<Saved>) => void): void; data?: Partial<Saved> }
const hot = (window as unknown as { claude?: { hot?: Hot } }).claude?.hot
function restore(d: Partial<Saved>) {
  if (typeof d.lat === 'number' && typeof d.lon === 'number') {
    custom = { ...custom, lat: d.lat, lon: d.lon }
    input('lat').value = String(d.lat); input('lon').value = String(d.lon)
  }
  if (d.place) setPlace(d.place === 'custom' ? custom : places.find(p => p.id === d.place) ?? places[0])
  if (typeof d.t === 'number') go(d.t)
  if (d.scale) setScale(true, true)
}
let saved: Partial<Saved> = {}
try { saved = JSON.parse(localStorage.getItem('moon-place') ?? '{}') } catch { /* start from Barcelona */ }
setPlace(place)
restore(saved)
hot?.snapshot(() => ({ place: place.id, lat: custom.lat, lon: custom.lon, t, scale: input('scale').checked }))
if (hot?.ready) hot.ready(d => restore(d ?? {}))
update()

let last = performance.now()
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  if (playing) {
    const next = t + dt * 1000 * Number($<HTMLSelectElement>('speed').value)
    go(next)
    if (t >= LAST) setPlaying(false)
  }
  if (dirty) { dirty = false; update() }
  orbit?.render(dt)
  eye?.render()
  if (stale && current) { stale = false; drawPath(current) } // straight after the close-up, whose picture it copies
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

try {
  const [day, night, moon, moon2, relief, relief2] = await Promise.all([loadMap(dayUrl), loadMap(nightUrl), loadMap(moonUrl), loadMap(moonUrl), loadMap(reliefUrl, false), loadMap(reliefUrl, false)])
  orbit = new OrbitView($<HTMLCanvasElement>('orbit'), { sun: $('l-sun'), earth: $('l-earth'), moon: $('l-moon'), place: $('l-place'), pin: $('l-pin') }, { day, night, moon, relief })
  eye = new SkyView($<HTMLCanvasElement>('eye'), moon2, relief2)
  setScale(input('scale').checked, true)
  dirty = true
} catch (e) {
  console.error(e)
  $('stage').hidden = true
  $('fail').hidden = false
  $('fail').textContent = 'The 3D views could not start. This browser may have WebGL turned off. The dates and times below still work.'
}
