import * as A from 'astronomy-engine'
import { Matrix4, Vector3 } from 'three'

export const KM_PER_AU = A.KM_PER_AU
export const EARTH_KM = 6378.14
export const MOON_KM = 1737.4
export const SUN_KM = 695_700
const RAD = Math.PI / 180
const ECL = A.Rotation_EQJ_ECL()

/** Astronomy Engine vector (J2000 equatorial) to scene axes: x/z is the ecliptic plane, y its north. */
const toScene = (v: A.Vector) => {
  const e = A.RotateVector(ECL, v)
  return new Vector3(e.x, e.z, -e.y)
}

/** Orientation for a three.js sphere wearing a map whose centre is longitude 0. */
const globe = (lon0: Vector3, north: Vector3) => {
  const n = north.clone().normalize()
  const x = lon0.clone().addScaledVector(n, -lon0.dot(n)).normalize()
  return new Matrix4().makeBasis(x, n, x.clone().cross(n))
}

export interface Sky {
  /** Earth-centred positions in km, scene axes. */
  moon: Vector3; sun: Vector3; observer: Vector3
  zenith: Vector3
  earthTurn: Matrix4; moonTurn: Matrix4
}

export function sky(t: number, lat: number, lon: number): Sky {
  const time = A.MakeTime(new Date(t)), obs = new A.Observer(lat, lon, 0)
  const at = (la: number, lo: number) => toScene(A.ObserverVector(time, new A.Observer(la, lo, 0), false))
  const axis = A.RotationAxis(A.Body.Moon, time)
  const north = toScene(axis.north)
  const node = toScene(A.VectorFromSphere(new A.Spherical(0, axis.ra * 15 + 90, 1), time))
  const w = axis.spin * RAD
  const prime = node.clone().multiplyScalar(Math.cos(w)).addScaledVector(north.clone().cross(node), Math.sin(w))
  return {
    moon: toScene(A.GeoMoon(time)).multiplyScalar(KM_PER_AU),
    sun: toScene(A.GeoVector(A.Body.Sun, time, true)).multiplyScalar(KM_PER_AU),
    observer: at(lat, lon).multiplyScalar(KM_PER_AU),
    zenith: toScene(A.RotateVector(A.Rotation_HOR_EQJ(time, obs), new A.Vector(0, 0, 1, time))).normalize(),
    earthTurn: globe(at(0, 0), at(90, 0)),
    moonTurn: globe(prime, north),
  }
}

export const moonPath = (t: number, n = 160): Vector3[] =>
  Array.from({ length: n + 1 }, (_, i) =>
    toScene(A.GeoMoon(new Date(t + (i / n - 0.5) * 27.32 * 86_400_000))).multiplyScalar(KM_PER_AU))

export function horizon(body: 'Moon' | 'Sun', t: number, lat: number, lon: number) {
  const time = new Date(t), obs = new A.Observer(lat, lon, 0)
  const q = A.Equator(body as A.Body, time, obs, true, true)
  const h = A.Horizon(time, obs, q.ra, q.dec, 'normal')
  return { alt: h.altitude, az: h.azimuth }
}

/** Angle from new Moon along the ecliptic: 0 new, 90 first quarter, 180 full, 270 last quarter. */
export const phaseAngle = (t: number) => A.MoonPhase(new Date(t))
export const litFraction = (t: number) => A.Illumination(A.Body.Moon, new Date(t)).phase_fraction

/** The four named moments get half a day either side; the stretches between take the other names. */
export function phaseName(angle: number): string {
  const near = (a: number) => Math.abs(((angle - a + 540) % 360) - 180) < 6.1
  if (near(0)) return 'New Moon'
  if (near(90)) return 'First quarter'
  if (near(180)) return 'Full Moon'
  if (near(270)) return 'Last quarter'
  return ['Waxing crescent', 'Waxing gibbous', 'Waning gibbous', 'Waning crescent'][Math.floor(angle / 90)]
}

export const nextPhase = (angle: number, t: number) => A.SearchMoonPhase(angle, new Date(t), 40)!.date.getTime()

/** First rise (+1) or set (-1) of the Moon within `days` after `t`, or null. */
export const riseSet = (dir: 1 | -1, t: number, lat: number, lon: number, days = 1) =>
  A.SearchRiseSet(A.Body.Moon, new A.Observer(lat, lon, 0), dir, new Date(t), days)?.date.getTime() ?? null

/** Names an eclipse in progress: a solar one as seen from the observer, a lunar one as it is everywhere. */
export function eclipse(s: Sky): string | null {
  const m = s.moon.clone().sub(s.observer), u = s.sun.clone().sub(s.observer)
  const gap = m.angleTo(u), rm = Math.asin(MOON_KM / m.length()), ru = Math.asin(SUN_KM / u.length())
  if (gap < rm + ru) return gap < rm - ru ? 'Total solar eclipse' : gap < ru - rm ? 'Annular solar eclipse' : 'Partial solar eclipse'
  if (s.moon.dot(s.sun) > 0) return null
  const axis = s.sun.clone().normalize(), off = s.moon.clone().addScaledVector(axis, -s.moon.dot(axis)).length()
  const umbra = EARTH_KM * 1.01 - s.moon.length() * (SUN_KM - EARTH_KM) / s.sun.length()
  return off + MOON_KM < umbra ? 'Total lunar eclipse' : off - MOON_KM < umbra ? 'Partial lunar eclipse' : null
}

export interface PathPoint { t: number; alt: number; az: number }
export interface Pass {
  start: number; end: number
  /** False where the Moon does not rise and set, so the window is just a day around the moment asked for. */
  bounded: boolean
  points: PathPoint[]; top: PathPoint
}

/** The Moon's trip across the sky at `t`, or the next one if it is down. Null if it stays down for two days. */
export function pass(t: number, lat: number, lon: number): Pass | null {
  const rise = riseSet(1, t, lat, lon, 2), set = riseSet(-1, t, lat, lon, 2)
  const up = set !== null && (rise === null || set < rise)
  const start = up ? riseSet(1, t, lat, lon, -2) : rise
  const end = up ? set : rise === null ? null : riseSet(-1, rise + 60_000, lat, lon, 2)
  if (!up && rise === null && horizon('Moon', t, lat, lon).alt < 0) return null
  const bounded = start !== null && end !== null
  const a = bounded ? start : t - 43_200_000, b = bounded ? end : t + 43_200_000
  const n = Math.ceil((b - a) / 300_000)
  const points = Array.from({ length: n + 1 }, (_, i) => { const at = a + (b - a) * i / n; return { t: at, ...horizon('Moon', at, lat, lon) } })
  return { start: a, end: b, bounded, points, top: points.reduce((x, y) => y.alt > x.alt ? y : x) }
}

export interface Night { dusk: number; dawn: number; /** When the Moon is up between sunset and sunrise. */ up: [number, number][] }

/** The night between two noons, and when the Moon is up during it. Null when the Sun does not set. */
export function night(noon: number, nextNoon: number, lat: number, lon: number): Night | null {
  const n = 48, at = (i: number) => noon + (nextNoon - noon) * i / n
  const spans = (alts: number[], above: boolean, level: number) => {
    const out: [number, number][] = [], v = alts.map(a => (a - level) * (above ? 1 : -1))
    let from = v[0] > 0 ? noon : NaN
    for (let i = 1; i <= n; i++) {
      const cross = at(i - 1 + v[i - 1] / (v[i - 1] - v[i]))
      if (v[i - 1] <= 0 && v[i] > 0) from = cross
      if (v[i - 1] > 0 && v[i] <= 0) out.push([from, cross])
    }
    if (v[n] > 0) out.push([from, nextNoon])
    return out
  }
  const row = (b: 'Moon' | 'Sun') => Array.from({ length: n + 1 }, (_, i) => horizon(b, at(i), lat, lon).alt)
  const dark = spans(row('Sun'), false, -0.27)[0]
  if (!dark) return null
  const [dusk, dawn] = dark
  const up = spans(row('Moon'), true, -0.27).map(([a, b]): [number, number] => [Math.max(a, dusk), Math.min(b, dawn)]).filter(([a, b]) => b - a > 60_000)
  return { dusk, dawn, up }
}
