import * as T from 'three'

const vert = /* glsl */`
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main(){
  vUv = uv;
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`

/** Moon dust scatters light back at its source, so a full Moon is evenly bright to the edge (Lommel-Seeliger). */
const moonFrag = /* glsl */`
uniform sampler2D map; uniform sampler2D relief; uniform vec3 pole; uniform vec3 sun; uniform vec3 back; uniform float earthshine;
uniform vec3 shadowAxisPoint; uniform float umbra; uniform float penumbra;
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main(){
  vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
  // Tilt the surface by the real slopes, a little exaggerated, so craters cast shade near the shadow line.
  vec2 slope = (texture2D(relief, vUv).rg * 255.0 - 128.0) / 127.0 * 0.5 * 1.8;
  vec3 east = normalize(cross(pole, n)), north = cross(n, east);
  vec3 b = normalize(n - east * slope.x - north * slope.y);
  float m0 = max(dot(b, sun), 0.0) * smoothstep(-0.03, 0.06, dot(n, sun)), m = max(dot(n, v), 0.0);
  float lit = min(2.0 * m0 / (m0 + m + 1e-3), 1.3) * smoothstep(0.0, 0.3, m0 + 0.1);
  vec3 tex = pow(texture2D(map, vUv).rgb, vec3(1.15)) * vec3(1.55, 1.5, 1.42);
  vec3 col = tex * lit;
  if (penumbra > 0.0) {
    vec3 p = vW - shadowAxisPoint;
    float d = length(p - sun * dot(p, sun));
    float inPen = 1.0 - smoothstep(umbra, penumbra, d);
    float inUmb = 1.0 - smoothstep(umbra * 0.93, umbra * 1.02, d);
    col *= 1.0 - 0.75 * inPen;
    col = mix(col, tex * lit * vec3(0.30, 0.085, 0.03) * (0.5 + 0.6 * d / umbra), inUmb);
  }
  col += tex * vec3(0.75, 0.9, 1.1) * earthshine + back;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`

const earthFrag = /* glsl */`
uniform sampler2D map; uniform sampler2D night; uniform vec3 sun;
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main(){
  vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
  float c = dot(n, sun), day = smoothstep(-0.1, 0.15, c);
  vec3 base = texture2D(map, vUv).rgb;
  vec3 col = base * (0.012 + 1.5 * day * (0.3 + 0.7 * max(c, 0.0)));
  col += texture2D(night, vUv).rgb * vec3(1.0, 0.82, 0.55) * (1.0 - day) * 1.3;
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  col += vec3(0.25, 0.5, 0.9) * rim * (0.08 + 0.8 * day);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`

const V = () => ({ value: new T.Vector3() })

export const moonMaterial = (map: T.Texture, relief: T.Texture) => new T.ShaderMaterial({
  vertexShader: vert, fragmentShader: moonFrag,
  uniforms: { map: { value: map }, relief: { value: relief }, pole: V(), sun: V(), back: { value: new T.Color(0, 0, 0) }, earthshine: { value: 0.01 }, shadowAxisPoint: V(), umbra: { value: 0 }, penumbra: { value: 0 } },
})
export const earthMaterial = (map: T.Texture, night: T.Texture) => new T.ShaderMaterial({
  vertexShader: vert, fragmentShader: earthFrag,
  uniforms: { map: { value: map }, night: { value: night }, sun: V() },
})

export async function loadMap(url: string, color = true) {
  const t = await new T.TextureLoader().loadAsync(url)
  if (color) t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 8
  t.wrapS = T.RepeatWrapping
  return t
}

export function renderer(canvas: HTMLCanvasElement) {
  const r = new T.WebGLRenderer({ canvas, antialias: true })
  r.setPixelRatio(Math.min(devicePixelRatio, 2))
  return r
}

/** Matches the drawing buffer to the canvas's box. Returns width / height, or 0 when hidden. */
export function fit(r: T.WebGLRenderer): number {
  const { clientWidth: w, clientHeight: h } = r.domElement
  if (!w || !h) return 0
  const s = r.getSize(new T.Vector2())
  if (s.x !== w || s.y !== h) r.setSize(w, h, false)
  return w / h
}
