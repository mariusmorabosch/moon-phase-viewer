import type { Pass, PathPoint } from './astro.ts'

const RAD = Math.PI / 180
const NAMES = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']

export interface PathScene {
  pass: Pass | null
  now: PathPoint
  sun: { alt: number; az: number }
  /** Angle between the Moon and Sun, degrees. */
  gap: number
  sky: string
  /** 0 in daylight, 1 in full night. */
  dark: number
  /** Shown above the horizon when the Moon is down. */
  message: string
  /** Label the Moon with its height; off while time moves, when it would only flicker. */
  height: boolean
  hour(t: number): { h: number; min: number }
}
/** Where the close-up drew the Moon, so the same picture can be reused here. */
export interface Disc { canvas: HTMLCanvasElement; radius: number; turn: number }

/** The sky from one spot, facing the Moon's highest point. Stereographic, so the horizon is straight and the path is an arc. */
export class PathView {
  private g: CanvasRenderingContext2D
  private face = 180
  private sx = 1; private sy = 1; private W = 0; private ground = 0
  private canvas: HTMLCanvasElement
  constructor(canvas: HTMLCanvasElement) { this.canvas = canvas; this.g = canvas.getContext('2d')! }

  private at(alt: number, az: number): [number, number, boolean] {
    const d = (az - this.face) * RAD, a = alt * RAD, k = 1 + Math.cos(a) * Math.cos(d)
    return [this.W / 2 + Math.cos(a) * Math.sin(d) / k * this.sx, this.ground - Math.sin(a) / k * this.sy, k > 0.16]
  }

  get facing() { return this.face === 180 ? 'south' : 'north' }

  /** The moment on the path nearest to a point on the canvas. */
  nearest(p: Pass, x: number, y: number): number {
    let best = Infinity, t = p.start
    for (const q of p.points) {
      const [a, b, ok] = this.at(q.alt, q.az), d = (a - x) ** 2 + (b - y) ** 2
      if (ok && d < best) { best = d; t = q.t }
    }
    return t
  }

  draw(s: PathScene, disc: Disc | null) {
    const { g, canvas } = this, W = canvas.clientWidth, H = canvas.clientHeight, dpr = Math.min(devicePixelRatio, 2)
    if (!W || !H) return
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr) }
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    this.W = W
    this.ground = H - 46
    const p = s.pass
    if (p) this.face = Math.cos(p.top.az * RAD) > 0 ? 0 : 180

    // Fit the whole arc, leaving the title's room above it.
    const R = Math.max(15, Math.min(24, W * 0.026)), room = this.ground - 84 - R
    let far = 1.15, high = 0.35
    this.sx = this.sy = 1
    for (const q of p?.points ?? []) {
      const [x, y, ok] = this.at(q.alt, q.az)
      if (ok) { far = Math.max(far, Math.abs(x - W / 2)); high = Math.max(high, this.ground - y) }
    }
    this.sx = W / 2 / (Math.min(far, 2.3) * 1.1)
    this.sy = Math.min(room / high, this.sx * 2.6)

    // Sky, with a glow on the horizon where the Sun is close to it.
    const grad = g.createLinearGradient(0, 0, 0, this.ground)
    grad.addColorStop(0, s.sky); grad.addColorStop(1, `color-mix(in srgb, ${s.sky} 72%, #b9c6d6)`)
    g.fillStyle = grad
    g.fillRect(0, 0, W, H)
    for (let i = 0, r = 11; i < 150 && s.dark > 0; i++) {
      const n = () => (r = r * 16807 % 2147483647) / 2147483647
      g.globalAlpha = s.dark * (0.15 + 0.5 * n())
      g.fillStyle = '#fff'
      g.fillRect(n() * W, n() * this.ground, 1.4, 1.4)
    }
    g.globalAlpha = 1
    const [sunX, sunY, sunOk] = this.at(s.sun.alt, s.sun.az), glow = Math.max(0, 1 - Math.abs(s.sun.alt + 2) / 10)
    if (glow && sunOk) {
      const c = g.createRadialGradient(sunX, this.ground, 0, sunX, this.ground, W * 0.4)
      c.addColorStop(0, `rgba(255,170,105,${0.6 * glow})`); c.addColorStop(1, 'rgba(255,170,105,0)')
      g.fillStyle = c
      g.fillRect(0, 0, W, this.ground)
    }

    g.font = '500 13px "Hanken Grotesk", system-ui, sans-serif'
    g.textAlign = 'center'
    if (p) {
      const done = p.points.filter(q => q.t <= s.now.t), here = s.now.t >= p.start && s.now.t <= p.end
      this.trace(p.points)
      g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 2; g.setLineDash([2, 7]); g.lineCap = 'round'; g.stroke()
      if (here) { this.trace([...done, s.now]); g.strokeStyle = '#ff6a4d'; g.lineWidth = 3.5; g.setLineDash([]); g.stroke() }
      g.setLineDash([])
      // Labels sit inside the arc, clear of the Moon's disc, so they never have to move as it passes.
      let lx = -999, ly = -999
      for (let i = 1; i < p.points.length - 1; i++) {
        const w = s.hour(p.points[i].t)
        if (w.h === s.hour(p.points[i - 1].t).h) continue
        const f = 1 - w.min / 5, a = p.points[i - 1], b = p.points[i] // step back to the hour itself
        const [x0, y0, ok0] = this.at(a.alt, a.az), [x1, y1, ok] = this.at(b.alt, b.az)
        const x = x0 + (x1 - x0) * f, y = y0 + (y1 - y0) * f
        if (!ok || !ok0 || y > this.ground - 4) continue
        g.fillStyle = '#fff'
        g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill()
        const len = Math.hypot(x1 - x0, y1 - y0) || 1, turn = x1 > x0 ? 1 : -1, off = R + 17
        const tx = x - (y1 - y0) / len * turn * off, ty = y + (x1 - x0) / len * turn * off * 0.9 + 4
        if (Math.hypot(tx - lx, ty - ly) < 46 || ty > this.ground - 8 || tx < 22 || tx > W - 22) continue
        g.fillText(`${w.h}:00`, tx, ty)
        lx = tx; ly = ty
      }
    }
    if (s.message) {
      g.fillStyle = '#fff'; g.font = '650 15px "Hanken Grotesk", system-ui, sans-serif'
      g.fillText(s.message, W / 2, 90)
      g.font = '500 13px "Hanken Grotesk", system-ui, sans-serif'
    }

    // Sun and Moon are drawn far larger than life, so near an eclipse their gap is enlarged to match.
    const [mx, my, mOk] = this.at(s.now.alt, s.now.az), shown = s.now.alt > -0.9 && mOk
    if (s.sun.alt > -3 && sunOk) {
      const e = Math.min(1, Math.max(0, (s.gap - 0.6) / 9)), L = Math.hypot(sunX - mx, sunY - my) || 1
      const off = s.gap < 9.6 ? L * e + (1 - e) * s.gap / 0.26 * R : L
      const x = mx + (sunX - mx) / L * off, y = my + (sunY - my) / L * off
      const c = g.createRadialGradient(x, y, R * 0.8, x, y, R * 3)
      c.addColorStop(0, 'rgba(255,240,200,.55)'); c.addColorStop(1, 'rgba(255,240,200,0)')
      g.fillStyle = c; g.fillRect(x - R * 3, y - R * 3, R * 6, R * 6)
      g.fillStyle = '#fff3d2'
      g.beginPath(); g.arc(x, y, R, 0, 7); g.fill()
    }
    if (shown && disc) {
      const [zx, zy] = this.at(s.now.alt + 0.5, s.now.az), lean = Math.atan2(zx - mx, my - zy)
      const r = disc.radius * disc.canvas.width / disc.canvas.clientWidth
      g.save()
      g.translate(mx, my)
      g.rotate(lean - disc.turn)
      g.beginPath(); g.arc(0, 0, R, 0, 7); g.clip()
      // Adding light keeps the Moon's dark side the colour of the sky; in front of the Sun it must cover it.
      if (s.gap > 1.2) { g.save(); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = grad; g.fillRect(mx - R, my - R, 2 * R, 2 * R); g.restore() }
      if (s.gap > 1.2) g.globalCompositeOperation = 'lighter'
      g.drawImage(disc.canvas, disc.canvas.width / 2 - r, disc.canvas.height / 2 - r, 2 * r, 2 * r, -R, -R, 2 * R, 2 * R)
      g.restore()
      g.fillStyle = '#fff'
      g.font = '650 15px "Hanken Grotesk", system-ui, sans-serif'
      if (s.height) g.fillText(`${Math.max(0, Math.round(s.now.alt))}° up`, Math.min(W - 30, Math.max(30, mx)), my - R - 9)
      g.font = '500 13px "Hanken Grotesk", system-ui, sans-serif'
    }

    // Ground with a low ridge.
    g.fillStyle = '#14130f'
    g.beginPath(); g.moveTo(0, H)
    for (let x = 0; x <= W + 8; x += 8) g.lineTo(x, this.ground - Math.max(0, 2 + 2.5 * Math.sin(x / 47) + 2 * Math.sin(x / 19 + 1)))
    g.lineTo(W + 8, H); g.fill()
    for (let i = 0; i < 8; i++) {
      const [x, , ok] = this.at(0, i * 45)
      if (!ok || x < 14 || x > W - 14) continue
      g.fillStyle = '#cfcabd'
      g.fillText(NAMES[i], x, this.ground + 19)
    }
  }

  private trace(pts: { alt: number; az: number }[]) {
    const { g } = this
    g.beginPath()
    let pen = false
    for (const q of pts) {
      const [x, y, ok] = this.at(q.alt, q.az)
      if (ok) pen ? g.lineTo(x, y) : g.moveTo(x, y)
      pen = ok
    }
  }
}
