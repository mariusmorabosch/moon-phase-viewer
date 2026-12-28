import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { EARTH_KM, MOON_KM, SUN_KM, moonPath, type Sky } from './astro.ts'
import { earthMaterial, fit, moonMaterial, renderer } from './bodies.ts'

const MOON_R = MOON_KM / EARTH_KM
// Squeezed layout, in Earth radii. The Earth and Moon keep their true relative sizes.
const NEAR = { moon: 5.4 / 384_400, sun: 9.6, sunR: 1.4 }
const mixLog = (a: number, b: number, k: number) => Math.exp(Math.log(a) * (1 - k) + Math.log(b) * k)

/** Earth, Moon and Sun from outside, turned so the Sun is always on the left. */
export class OrbitView {
  scale = 0 // 0 squeezed, 1 true
  private goal = 0
  private r: T.WebGLRenderer
  private scene = new T.Scene()
  private cam = new T.PerspectiveCamera(32, 1, 0.1, 1000)
  private ctl: OrbitControls
  private earth: T.Mesh<T.SphereGeometry, T.ShaderMaterial>
  private moon: T.Mesh<T.SphereGeometry, T.ShaderMaterial>
  private sun = new T.Group()
  private sight = new T.Line(new T.BufferGeometry(), new T.LineBasicMaterial({ color: '#ff6a4d', transparent: true, opacity: 0.85 }))
  private path = new T.Line(new T.BufferGeometry(), new T.LineBasicMaterial({ color: '#b9b4a6', transparent: true, opacity: 0.6 }))
  private pathAt = NaN
  private pathKm: T.Vector3[] = []
  private sky?: Sky
  private ground?: Sky
  private touched = false
  private aspect = 0
  private stars: T.Points
  private labels: Record<'sun' | 'earth' | 'moon' | 'place' | 'pin', HTMLElement>

  constructor(canvas: HTMLCanvasElement, labels: OrbitView['labels'], maps: { day: T.Texture; night: T.Texture; moon: T.Texture; relief: T.Texture }) {
    this.labels = labels
    this.r = renderer(canvas)
    this.r.setClearColor('#0c0c0e')
    this.earth = new T.Mesh(new T.SphereGeometry(1, 96, 64), earthMaterial(maps.day, maps.night))
    this.moon = new T.Mesh(new T.SphereGeometry(1, 64, 48), moonMaterial(maps.moon, maps.relief))
    this.earth.matrixAutoUpdate = false
    this.sun.add(new T.Mesh(new T.SphereGeometry(1, 48, 32), new T.MeshBasicMaterial({ color: '#fff3d2' })), glow())
    this.stars = starfield()
    this.path.frustumCulled = this.sight.frustumCulled = false
    this.scene.add(this.earth, this.moon, this.sun, this.sight, this.path, this.stars)
    this.ctl = new OrbitControls(this.cam, canvas)
    this.ctl.enableDamping = true
    this.ctl.enablePan = false
    this.ctl.addEventListener('start', () => { this.touched = true })
  }

  get trueScale() { return this.goal === 1 }
  setTrueScale(on: boolean, instant: boolean) {
    this.goal = on ? 1 : 0
    this.touched = false
    if (instant) this.scale = this.goal
    this.aspect = 0
  }
  resetCamera() { this.touched = false; this.aspect = 0 }

  /** `ground` sets which way the Earth is turned; pass the same time each day to stop it spinning. */
  set(t: number, sky: Sky, ground = sky) {
    this.sky = sky
    this.ground = ground
    if (!(Math.abs(t - this.pathAt) < 1.5 * 3_600_000)) { this.pathAt = t; this.pathKm = moonPath(t) }
  }

  private frame(aspect: number) {
    const k = this.scale, half = mixLog(10.8, 72, k)
    const d = half / (Math.tan(this.cam.fov * T.MathUtils.DEG2RAD / 2) * Math.min(aspect, 1.9))
    // Turn and zoom around the Earth, which the Moon circles. The Sun only has to fit in the first view.
    this.ctl.target.set(0, 0, 0)
    this.cam.position.copy(this.ctl.target).add(new T.Vector3(0.22, 0.5, 0.84).normalize().multiplyScalar(d))
  }

  render(dt: number) {
    const aspect = fit(this.r), s = this.sky
    if (!aspect || !s) return
    if (this.scale !== this.goal) {
      const step = dt / 1.1
      this.scale = this.goal ? Math.min(1, this.scale + step) : Math.max(0, this.scale - step)
      this.frame(aspect)
    } else if (Math.abs(aspect - this.aspect) > 0.01 && !this.touched) this.frame(aspect)
    this.aspect = aspect
    const k = this.scale * this.scale * (3 - 2 * this.scale)

    const sunLeft = (q: Sky) => new T.Matrix4().makeRotationY(Math.PI - Math.atan2(-q.sun.z, q.sun.x))
    const turn = sunLeft(s), e = this.ground ?? s, turnE = sunLeft(e)
    const km = mixLog(NEAR.moon, 1 / EARTH_KM, k)
    const sunDir = s.sun.clone().normalize().applyMatrix4(turn)
    const sunR = mixLog(NEAR.sunR, SUN_KM / EARTH_KM, k)
    this.sun.position.copy(sunDir).multiplyScalar(mixLog(NEAR.sun, s.sun.length() / EARTH_KM, k))
    this.sun.scale.setScalar(sunR)

    this.earth.matrix.multiplyMatrices(turnE, e.earthTurn)
    this.earth.material.uniforms.sun.value.copy(sunDir)
    const moonAt = s.moon.clone().multiplyScalar(km).applyMatrix4(turn)
    this.moon.quaternion.setFromRotationMatrix(new T.Matrix4().multiplyMatrices(turn, s.moonTurn))
    this.moon.position.copy(moonAt)
    this.moon.scale.setScalar(MOON_R)
    this.moon.material.uniforms.sun.value.copy(sunDir)
    this.moon.material.uniforms.pole.value.set(0, 1, 0).applyQuaternion(this.moon.quaternion)

    const pin = e.observer.clone().normalize().applyMatrix4(turnE)
    // The line of sight shows only while the Moon is above this place's true horizon. It is straight, so with the
    // squeezed distance it clips the edge of the Earth when the Moon is low.
    const eye = e.observer.clone().applyMatrix4(turnE), look = s.moon.clone().applyMatrix4(turn).sub(eye).normalize()
    const up = look.dot(e.zenith.clone().applyMatrix4(turnE)) > Math.sin(-0.3 * T.MathUtils.DEG2RAD)
    this.sight.visible = up
    if (up) this.sight.geometry.setFromPoints([pin, moonAt])
    this.path.geometry.setFromPoints(this.pathKm.map(p => p.clone().multiplyScalar(km).applyMatrix4(turn)))

    this.ctl.minDistance = 2.2
    this.ctl.maxDistance = mixLog(70, 900, k)
    this.ctl.update()
    const d = this.cam.position.distanceTo(this.ctl.target)
    this.cam.near = Math.max(0.05, d * 0.02)
    this.cam.far = 60_000
    this.cam.aspect = aspect
    this.cam.updateProjectionMatrix()
    this.stars.position.copy(this.cam.position)
    this.stars.rotation.y = Math.PI - Math.atan2(-s.sun.z, s.sun.x)
    this.r.render(this.scene, this.cam)

    const under = new T.Vector3(0, 1, 0).applyQuaternion(this.cam.quaternion)
    this.label('sun', this.sun.position.clone().addScaledVector(under, -sunR * 1.1), 8)
    this.label('earth', under.clone().multiplyScalar(-1.05), 6)
    this.label('moon', moonAt.clone().addScaledVector(under, -MOON_R * 1.1), 6)
    // The city marker keeps its size on screen. On the far side it shows faintly, as if through the Earth.
    const globe = 1 / (d * Math.tan(this.cam.fov * T.MathUtils.DEG2RAD / 2)) * this.r.domElement.clientHeight / 2
    const far = pin.dot(this.cam.position.clone().sub(pin)) < 0, shown = globe > 12
    this.label('pin', shown ? pin : null, 0)
    const across = pin.clone().sub(under.clone().multiplyScalar(pin.dot(under)))
    this.label('place', shown ? across.addScaledVector(under, 1.05) : null, -30)
    for (const id of ['pin', 'place'] as const) this.labels[id].classList.toggle('far', far)
    this.labels.pin.classList.toggle('up', up)
  }

  private label(id: keyof OrbitView['labels'], at: T.Vector3 | null, dy: number) {
    const el = this.labels[id], c = this.r.domElement, p = at?.clone().project(this.cam)
    const show = !!p && p.z < 1 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1
    el.style.visibility = show ? 'visible' : 'hidden'
    if (show) el.style.transform = `translate(${(p.x + 1) / 2 * c.clientWidth}px, ${(1 - p.y) / 2 * c.clientHeight + dy}px) translateX(-50%)`
  }
}

function glow() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!, grad = g.createRadialGradient(128, 128, 20, 128, 128, 128)
  grad.addColorStop(0, 'rgba(255,226,160,.9)')
  grad.addColorStop(0.35, 'rgba(255,196,110,.28)')
  grad.addColorStop(1, 'rgba(255,180,90,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 256, 256)
  const s = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(c), blending: T.AdditiveBlending, depthWrite: false }))
  s.scale.setScalar(5.5)
  return s
}

/** Decorative: evenly scattered points, not a star catalogue. */
function starfield() {
  const pos: number[] = [], col: number[] = []
  let seed = 7
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 1400; i++) {
    const y = rnd() * 2 - 1, a = rnd() * Math.PI * 2, q = Math.sqrt(1 - y * y), b = 0.15 + rnd() ** 4 * 0.7
    pos.push(q * Math.cos(a) * 40_000, y * 40_000, q * Math.sin(a) * 40_000)
    col.push(b, b, b)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3))
  const p = new T.Points(g, new T.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, depthWrite: false }))
  p.renderOrder = -1
  p.frustumCulled = false
  return p
}
