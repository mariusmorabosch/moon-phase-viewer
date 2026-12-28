import * as T from 'three'
import { EARTH_KM, MOON_KM, SUN_KM, type Sky } from './astro.ts'
import { fit, moonMaterial, renderer } from './bodies.ts'

/** The Moon through a long lens from the chosen place. Units: Moon radii. */
export class SkyView {
  private r: T.WebGLRenderer
  private scene = new T.Scene()
  private cam = new T.PerspectiveCamera(1, 1, 100, 100_000)
  private moon: T.Mesh<T.SphereGeometry, T.ShaderMaterial>
  private sun = new T.Mesh(new T.SphereGeometry(1, 48, 32), new T.MeshBasicMaterial({ color: '#fff6df' }))
  private ready = false
  /** How far the picture still has to turn, clockwise, to match the real sky; and the Moon's radius in CSS pixels. */
  turnLeft = 0
  radius = 0
  private angular = 0

  constructor(canvas: HTMLCanvasElement, map: T.Texture, relief: T.Texture) {
    this.r = renderer(canvas)
    this.moon = new T.Mesh(new T.SphereGeometry(1, 128, 96), moonMaterial(map, relief))
    this.scene.add(this.moon, this.sun)
  }

  /**
   * Holds the Moon's face, size and north (south up for southern places) still, so only the shadow moves.
   * `turnLeft` tells the sky path how to turn this picture to the real tilt.
   * `centred` looks from the middle of the Earth, which removes the daily sway of a place on its surface.
   */
  set(s: Sky, back: T.Color, lit: number, south: boolean, centred: boolean) {
    this.ready = true
    this.r.setClearColor(back)
    const eye = (centred ? new T.Vector3() : s.observer.clone()).sub(s.moon).divideScalar(MOON_KM)
    const toSun = s.sun.clone().sub(s.moon)
    this.cam.position.copy(eye)
    const view = eye.clone().normalize().negate(), flat = (v: T.Vector3) => v.addScaledVector(view, -v.dot(view)).normalize()
    const pole = new T.Vector3().setFromMatrixColumn(s.moonTurn, 1)
    const steady = flat(pole.clone().multiplyScalar(south ? -1 : 1)), real = flat(s.zenith.clone())
    const turn = Math.atan2(steady.clone().cross(real).dot(view), steady.dot(real))
    this.cam.up.copy(steady)
    this.turnLeft = turn
    const toward = view.clone().negate(), north = flat(pole.clone())
    const still = new T.Matrix4().makeBasis(toward, north, toward.clone().cross(north))
    this.moon.quaternion.setFromRotationMatrix(still)
    this.angular = Math.asin(1 / eye.length())
    this.cam.lookAt(0, 0, 0)
    const u = this.moon.material.uniforms
    u.sun.value.copy(toSun).normalize()
    u.pole.value.set(0, 1, 0).applyQuaternion(this.moon.quaternion)
    u.back.value.copy(back)
    // A thin Moon faces a nearly full Earth, which lights its dark side.
    u.earthshine.value = 0.022 * (1 - lit)

    // Earth's shadow at the Moon's distance, slightly enlarged by the atmosphere.
    const d = s.moon.length(), D = s.sun.length()
    u.shadowAxisPoint.value.copy(s.moon).multiplyScalar(-1 / MOON_KM)
    const behind = s.moon.dot(s.sun) < 0
    u.umbra.value = (EARTH_KM * 1.01 - d * (SUN_KM - EARTH_KM) / D) / MOON_KM
    u.penumbra.value = behind ? (EARTH_KM * 1.01 + d * (SUN_KM + EARTH_KM) / D) / MOON_KM : 0

    // The real Sun is 390 times farther: draw it closer at the same angular size, still behind the Moon.
    this.sun.visible = !centred // eclipses only make sense from a place
    const dir = s.sun.clone().sub(s.observer), far = 1000
    this.sun.scale.setScalar(far * SUN_KM / dir.length())
    this.sun.position.copy(eye).addScaledVector(dir.normalize(), far)
  }

  get canvas() { return this.r.domElement }

  render() {
    const aspect = fit(this.r)
    if (!aspect || !this.ready) return
    // Degrees over the shorter side. The Moon spans about 0.5; zooming cancels its changing distance.
    const across = 0.76 * this.angular / (0.2588 * Math.PI / 180)
    this.cam.fov = aspect >= 1 ? across : across / aspect
    this.cam.aspect = aspect
    this.cam.updateProjectionMatrix()
    this.radius = Math.tan(this.angular) / Math.tan(this.cam.fov * Math.PI / 360) * this.r.domElement.clientHeight / 2
    this.r.render(this.scene, this.cam)
  }
}
