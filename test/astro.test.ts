import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as A from 'astronomy-engine'
import { Vector3 } from 'three'
import { EARTH_KM, MOON_KM, SUN_KM, eclipse, horizon, litFraction, nextPhase, night, pass, phaseAngle, phaseName, sky } from '../src/astro.ts'
import { clock, dayBounds, fromWall, wall } from '../src/time.ts'

const BCN = [41.3874, 2.1686] as const
const deg = (a: number) => a * 180 / Math.PI
const near = (a: number, b: number, tol: number, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b}`)

test('published phase times (UTC, to the minute)', () => {
  // 12 Aug 2026 new Moon 17:37; 3 Mar 2026 full Moon 11:38; 24 Dec 2026 full Moon 01:28.
  near(nextPhase(0, Date.UTC(2026, 7, 1)), Date.UTC(2026, 7, 12, 17, 37), 90_000, 'new')
  near(nextPhase(180, Date.UTC(2026, 2, 1)), Date.UTC(2026, 2, 3, 11, 38), 90_000, 'full')
  near(nextPhase(180, Date.UTC(2026, 11, 20)), Date.UTC(2026, 11, 24, 1, 28), 90_000, 'full')
})

test('phase names and lit fraction agree', () => {
  const full = Date.UTC(2026, 11, 24, 1, 28)
  assert.equal(phaseName(phaseAngle(full)), 'Full Moon')
  assert.ok(litFraction(full) > 0.99)
  assert.equal(phaseName(45), 'Waxing crescent')
  assert.equal(phaseName(300), 'Waning crescent')
  assert.equal(phaseName(358), 'New Moon')
})

test('scene direction to the Moon and Sun matches altitude from Barcelona', () => {
  for (let i = 0; i < 40; i++) {
    const t = Date.UTC(2026, 0, 3, 5) + i * 9.3 * 86_400_000 / 1.7
    const s = sky(t, ...BCN)
    for (const b of ['Moon', 'Sun'] as const) {
      const dir = (b === 'Moon' ? s.moon : s.sun).clone().sub(s.observer).normalize()
      const alt = deg(Math.asin(dir.dot(s.zenith)))
      const q = A.Equator(b as A.Body, new Date(t), new A.Observer(...BCN, 0), true, true)
      near(alt, A.Horizon(new Date(t), new A.Observer(...BCN, 0), q.ra, q.dec).altitude, 0.02, b)
    }
  }
})

test('the Moon turns the right face to Earth (libration)', () => {
  for (let i = 0; i < 30; i++) {
    const t = Date.UTC(2026, 0, 1) + i * 11.7 * 86_400_000
    const s = sky(t, ...BCN), lib = A.Libration(new Date(t))
    const p = s.moon.clone().negate().normalize().applyMatrix4(s.moonTurn.clone().invert())
    near(deg(Math.asin(p.y)), lib.elat, 0.2, 'lat')
    near(deg(Math.atan2(-p.z, p.x)), lib.elon, 0.2, 'lon')
  }
})

test('the marker sits on Barcelona on the globe map', () => {
  const s = sky(Date.UTC(2026, 5, 1), ...BCN)
  const p = s.observer.clone().normalize().applyMatrix4(s.earthTurn.clone().invert())
  near(deg(Math.asin(p.y)), 41.2, 0.2)
  near(deg(Math.atan2(-p.z, p.x)), 2.1686, 0.05)
})

test('eclipses line up: Barcelona 12 Aug 2026, umbra 3 Mar 2026', () => {
  let best = 9, at = 0
  for (let t = Date.UTC(2026, 7, 12, 17); t < Date.UTC(2026, 7, 12, 20); t += 60_000) {
    const s = sky(t, ...BCN)
    const m = s.moon.clone().sub(s.observer), u = s.sun.clone().sub(s.observer)
    const gap = deg(m.angleTo(u))
    if (gap < best) { best = gap; at = t }
  }
  // Barcelona sees a very deep partial at about 20:30 local time.
  assert.ok(best < 0.03, `gap ${best}`)
  near(at, Date.UTC(2026, 7, 12, 18, 30), 5 * 60_000, 'max eclipse')
  const s = sky(Date.UTC(2026, 2, 3, 11, 34), ...BCN), axis = s.sun.clone().negate().normalize()
  const off = s.moon.clone().sub(axis.clone().multiplyScalar(s.moon.dot(axis))).length()
  const umbra = EARTH_KM * 1.01 - s.moon.length() * (SUN_KM - EARTH_KM) / s.sun.length()
  assert.ok(off + MOON_KM < umbra, 'Moon wholly inside the umbra')
})

test('the same Moon is upside down in Sydney compared with Barcelona', () => {
  const tilt = (lat: number, lon: number, t: number) => {
    const s = sky(t, lat, lon), v = s.moon.clone().sub(s.observer).normalize()
    const up = s.zenith.clone().addScaledVector(v, -s.zenith.dot(v)).normalize()
    return up.dot(new Vector3().setFromMatrixColumn(s.moonTurn, 1))
  }
  const highest = (lat: number, lon: number) => {
    let b = -99, bt = 0
    for (let t = Date.UTC(2026, 11, 23, 12), e = t + 86_400_000; t < e; t += 600_000) { const h = horizon('Moon', t, lat, lon).alt; if (h > b) { b = h; bt = t } }
    return bt
  }
  assert.ok(tilt(...BCN, highest(...BCN)) > 0.8)
  assert.ok(tilt(-33.87, 151.21, highest(-33.87, 151.21)) < -0.8)
})

test('clock conversion, including daylight saving days', () => {
  const tz = 'Europe/Madrid'
  assert.equal(clock(Date.UTC(2026, 11, 21, 22, 44), tz), '23:44')
  const w = { y: 2026, m: 7, d: 1, h: 8, min: 15 }
  assert.deepEqual(wall(fromWall(w, tz), tz), w)
  const hours = (m: number, d: number) => { const [a, b] = dayBounds(Date.UTC(2026, m, d, 12), tz); return (b - a) / 3_600_000 }
  assert.equal(hours(2, 29), 23)
  assert.equal(hours(9, 25), 25)
  assert.equal(hours(5, 1), 24)
})

test('eclipses are named', () => {
  const at = (...d: [number, number, number, number, number]) => eclipse(sky(Date.UTC(...d), ...BCN))
  assert.equal(at(2026, 7, 12, 18, 25), 'Partial solar eclipse')
  assert.equal(at(2026, 2, 3, 11, 34), 'Total lunar eclipse')
  assert.equal(at(2026, 7, 28, 4, 13), 'Partial lunar eclipse')
  assert.equal(at(2026, 11, 24, 1, 28), null)
  assert.equal(eclipse(sky(Date.UTC(2026, 7, 12, 18, 29), 42.34, -3.70)), 'Total solar eclipse') // Burgos
})

test('a pass runs from moonrise to moonset around the moment asked for', () => {
  const t = Date.UTC(2026, 11, 21, 23), p = pass(t, ...BCN)!
  assert.ok(p.bounded && p.start < t && t < p.end)
  near(p.points[0].alt, 0, 1); near(p.points.at(-1)!.alt, 0, 1)
  assert.ok(p.points[0].az < 90 && p.points.at(-1)!.az > 270, 'a high winter Moon rises north of east')
  near(p.top.az, 180, 5)
  const down = Date.UTC(2026, 11, 21, 10), q = pass(down, ...BCN)!
  assert.ok(q.start > down && q.start - down < 86_400_000, 'the next pass when the Moon is down')
  let none = 0, round = 0
  for (let d = 0; d < 28; d++) { const r = pass(Date.UTC(2026, 11, 1 + d), 78.2, 15.6); if (!r) none++; else if (!r.bounded) round++ }
  assert.ok(none > 3 && round > 3, 'Svalbard has days with the Moon always down and always up')
})

test('moonlit hours of the night', () => {
  const noon = (d: number, m = 11) => Date.UTC(2026, m, d, 11)
  const at = (d: number) => night(noon(d), noon(d + 1), ...BCN)!
  // 24 Dec: full Moon, up nearly all night. 9 Dec: new Moon, down nearly all night.
  const share = (d: number) => { const q = at(d); return q.up.reduce((s, [a, b]) => s + b - a, 0) / (q.dawn - q.dusk) }
  assert.ok(share(23) > 0.95); assert.ok(share(8) < 0.05)
  const q = at(22), set = A.SearchRiseSet(A.Body.Moon, new A.Observer(...BCN, 0), -1, new Date(noon(22)), 1)!.date.getTime()
  near(at(18).up[0][1], A.SearchRiseSet(A.Body.Moon, new A.Observer(...BCN, 0), -1, new Date(at(18).dusk), 1)!.date.getTime(), 4 * 60_000, 'moonset')
  assert.ok(Math.min(set, q.dawn) - q.up[0][1] < 4 * 60_000)
  assert.equal(night(noon(21, 5), noon(22, 5), 69.65, 18.96), null, 'midnight sun')
  const polar = night(noon(21), noon(22), 78.2, 15.6)!
  assert.equal(polar.dawn - polar.dusk, 86_400_000)
})
