/**
 * THE WORLD — one continuous line-art surf scene behind the whole site (Three.js).
 *
 * Inspired by veramen.com's technical-drawing 3D: no textures, no models — every object is built from
 * lines in code, so the whole world weighs a few kilobytes on top of three.js.
 *
 * Chapters (scroll position t = 0 … 6, one unit per chapter):
 *   0 dawn, the ocean seen from above, El Hank lighthouse   1 the line-up, a board floating
 *   2 along the pier (one pillar per career step)           3 a wave stands up (AI expertise)
 *   4 inside the barrel, light at the exit (projects)        5 under water, sand ripples (skills)
 *   6 night: stars and the lighthouse beam (contact)
 * The camera rides a Catmull-Rom path through one keyframe per chapter, linearly: the easing lives in the scroll move.
 */
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, EdgesGeometry,
  Float32BufferAttribute, Group, IcosahedronGeometry, LineBasicMaterial, LineSegments, Mesh,
  PerspectiveCamera, Plane, Points, PointsMaterial, Raycaster, Scene, ShaderMaterial, Shape, ShapeGeometry, Vector2, Vector3,
  WebGLRenderer,
} from 'three'

export interface World {
  setProgress(t: number): void
  setPointer(x: number, y: number): void
  /** No frames at all (a dialog covers the page). */
  pause(on: boolean): void
  /** "Still" mode (user's pause control): the camera follows the scroll, nothing moves on its own. */
  setStill(on: boolean): void
  /** A finger touched the water at (x, y) CSS px on the canvas: a ring spreads from there. False if it missed the sea. */
  ripple(x: number, y: number): boolean
  dispose(): void
}

const IVORY = new Color('#FAF8F4'), SAND = new Color('#EEE6D8'), NIGHT = new Color('#121210')
const INK = new Color('#1A1A18'), GOLD = new Color('#BFA06A'), MOON = new Color('#E8E2D6')
const smoother = (x: number) => x * x * x * (x * (x * 6 - 15) + 10)
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const bump = (t: number, a: number, b: number, c: number, d: number) => clamp((t - a) / (b - a)) * (1 - clamp((t - c) / (d - c)))

/* ---------------------------------------------------------------- the ocean (GPU-animated line grid) */
const OCEAN_VS = /* glsl */ `
uniform float uTime, uSwell, uBig, uBigZ;
uniform vec3 uRip; // a touch on the water: x, z, start time
attribute float aKind;
varying float vAlpha;
varying float vCrest;
// the swell rolls in from the open sea toward the viewer and the shore (+z): phase = k·z − ω·t
float swell(vec2 p) {
  float h = sin(p.y * 0.16 - uTime * 0.85) * 0.9;
  h += sin(p.y * 0.29 + p.x * 0.05 - uTime * 1.25) * 0.35;
  h += sin(p.x * 0.11 - p.y * 0.07 + uTime * 0.6) * 0.22;
  return h * uSwell;
}
void main() {
  vec3 p = position;
  float h = swell(p.xz);
  // the big wave: a crest line marching toward the shore, steep in front, long behind, curling at the top
  float d = p.z - uBigZ;
  float crest = d < 0.0 ? exp(-pow(d / 15.0, 2.0)) : exp(-pow(d / 4.2, 2.0));
  float H = uBig * 9.0 * (0.72 + 0.28 * sin(p.x * 0.035 + uTime * 0.25));
  h += crest * H;
  p.z += uBig * smoothstep(0.6, 1.0, crest) * 3.6 * crest;
  // the touch ripple: one ring running outward, fading as it goes, gold on its crest
  float ra = uTime - uRip.z, ring = 0.0;
  if (ra > 0.0 && ra < 5.0) {
    float front = distance(p.xz, uRip.xy) - ra * 7.0;
    ring = exp(-front * front * 0.06) * sin(front * 1.1) * exp(-ra * 0.65) * smoothstep(0.0, 0.25, ra);
    h += ring * 2.1;
  }
  p.y += h;
  vCrest = max(crest * uBig, abs(ring) * 0.9);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float dist = -mv.z;
  vAlpha = (aKind > 0.5 ? 0.32 : 1.0) * pow(smoothstep(230.0, 25.0, dist), 1.6) * smoothstep(0.4, 5.0, dist);
  gl_Position = projectionMatrix * mv;
}`
const OCEAN_FS = /* glsl */ `
uniform vec3 uInk, uGold;
uniform float uOpacity;
varying float vAlpha;
varying float vCrest;
void main() {
  vec3 c = mix(uInk, uGold, smoothstep(0.35, 0.85, vCrest));
  gl_FragColor = vec4(c, vAlpha * uOpacity);
}`
/** JS twin of the shader swell (for things that float). */
const swellAt = (x: number, z: number, t: number, s: number) =>
  (Math.sin(z * 0.16 - t * 0.85) * 0.9 + Math.sin(z * 0.29 + x * 0.05 - t * 1.25) * 0.35 + Math.sin(x * 0.11 - z * 0.07 + t * 0.6) * 0.22) * s

function oceanGeometry(low: boolean) {
  const pos: number[] = [], kind: number[] = []
  const X0 = -190, X1 = 190, Z0 = -300, Z1 = 10
  const rowStep = low ? 3 : 2, seg = low ? 120 : 220
  for (let z = Z0; z <= Z1; z += rowStep) {             // swell lines, parallel to the shore
    for (let i = 0; i < seg; i++) {
      const xa = X0 + (i / seg) * (X1 - X0), xb = X0 + ((i + 1) / seg) * (X1 - X0)
      pos.push(xa, 0, z, xb, 0, z); kind.push(0, 0)
    }
  }
  const colStep = low ? 18 : 12, zseg = low ? 70 : 140
  for (let x = X0; x <= X1; x += colStep) {             // faint cross lines
    for (let i = 0; i < zseg; i++) {
      const za = Z0 + (i / zseg) * (Z1 - Z0), zb = Z0 + ((i + 1) / zseg) * (Z1 - Z0)
      pos.push(x, 0, za, x, 0, zb); kind.push(1, 1)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('aKind', new Float32BufferAttribute(kind, 1))
  return g
}

/* ---------------------------------------------------------------- small helpers */
const lineMat = (color: Color, opacity: number) => new LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false })
function polyline(points: number[][], closed = false) {
  const pos: number[] = []
  for (let i = 0; i < points.length - (closed ? 0 : 1); i++) {
    const a = points[i], b = points[(i + 1) % points.length]
    pos.push(...a, ...b)
  }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); return g
}
function merge(geos: BufferGeometry[]) {
  let n = 0; for (const g of geos) n += g.getAttribute('position').count
  const arr = new Float32Array(n * 3); let o = 0
  for (const g of geos) { const a = g.getAttribute('position').array as Float32Array; arr.set(a, o); o += a.length }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(arr, 3)); return g
}

/* ---------------------------------------------------------------- objects */
function lighthouse() {
  const g = new Group()
  const tower = new LineSegments(new EdgesGeometry(new CylinderGeometry(0.9, 1.5, 15, 10, 1, true)), lineMat(INK, 0.8))
  tower.position.y = 7.5
  const gallery = new LineSegments(new EdgesGeometry(new CylinderGeometry(1.5, 1.5, 0.4, 14)), lineMat(INK, 0.8)); gallery.position.y = 15.2
  const lantern = new LineSegments(new EdgesGeometry(new CylinderGeometry(0.8, 0.8, 1.8, 8)), lineMat(INK, 0.8)); lantern.position.y = 16.3
  const roof = new LineSegments(new EdgesGeometry(new CylinderGeometry(0.05, 1.0, 1.1, 8)), lineMat(INK, 0.8)); roof.position.y = 17.7
  const bands = merge([3, 6, 9, 12].map(y => { const pts: number[][] = []; for (let i = 0; i <= 24; i++) { const a = (i / 24) * Math.PI * 2, r = 1.5 - (y / 15) * 0.6; pts.push([Math.cos(a) * r, y, Math.sin(a) * r]) } return polyline(pts) }))
  g.add(tower, gallery, lantern, roof, new LineSegments(bands, lineMat(INK, 0.45)))
  return g
}

function beam() {
  // two long gold lines fanning out from the lantern — rotates at night
  const pts = [[0, 0, 0], [140, 4, -14], [0, 0, 0], [140, -4, 14], [140, 4, -14], [140, -4, 14]]
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pts.flat(), 3))
  return new LineSegments(g, new LineBasicMaterial({ color: GOLD, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }))
}

function surfboard(withRails = false) {
  // planform: a classic shortboard outline, nose at +x
  const s = new Shape()
  s.moveTo(-3.0, 0)
  s.bezierCurveTo(-3.0, 0.55, -1.6, 0.95, 0.2, 0.95)
  s.bezierCurveTo(2.0, 0.95, 3.0, 0.45, 3.4, 0)
  s.bezierCurveTo(3.0, -0.45, 2.0, -0.95, 0.2, -0.95)
  s.bezierCurveTo(-1.6, -0.95, -3.0, -0.55, -3.0, 0)
  const outline = new EdgesGeometry(new ShapeGeometry(s, 24))
  const g = new Group()
  const top = new LineSegments(outline, lineMat(INK, 0.9)); top.rotation.x = -Math.PI / 2
  // the rails: a slightly narrower bottom outline, tied to the deck all the way round
  const bottom = new LineSegments(outline, lineMat(INK, 0.55)); bottom.rotation.x = -Math.PI / 2
  bottom.position.y = -0.24; bottom.scale.set(0.97, 0.94, 1)
  const ties = merge(s.getSpacedPoints(26).map(p => polyline([[p.x, 0, -p.y], [p.x * 0.97, -0.24, -p.y * 0.94]])))
  const rails = new LineSegments(ties, lineMat(INK, 0.4))
  const stringer = new LineSegments(polyline([[-3, 0.02, 0], [3.4, 0.02, 0]]), lineMat(GOLD, 0.9))
  // three small fins, shortboard style (thruster): one on the stringer, two toed-in near the rails
  const yb = withRails ? -0.24 : 0
  const fin = (x: number, z: number) => polyline([[x + 0.36, yb, z], [x - 0.04, yb - 0.32, z], [x, yb, z]])
  const fins = new LineSegments(merge([fin(-2.75, 0), fin(-2.3, 0.6), fin(-2.3, -0.6)]), lineMat(INK, 0.8))
  if (withRails) g.add(bottom, rails)
  g.add(top, stringer, fins)
  return g
}

function pier() {
  const parts: BufferGeometry[] = []
  const x0 = 26, x1 = 32, zStart = 12, n = 10, step = 7
  for (let i = 0; i < n; i++) {
    const z = zStart - i * step
    for (const x of [x0, x1]) parts.push(polyline([[x, -6, z], [x, 3, z]]), polyline([[x - 0.35, -6, z], [x - 0.35, 3, z]]))
    parts.push(polyline([[x0, 3, z], [x1, 3, z]]), polyline([[x0, 0.5, z], [x1, -1.5, z]]))
  }
  const zEnd = zStart - (n - 1) * step
  for (const x of [x0, x1]) parts.push(polyline([[x, 3, zStart], [x, 3, zEnd]]), polyline([[x, 3.9, zStart], [x, 3.9, zEnd]]))
  for (let z = zStart; z >= zEnd; z -= 1.4) parts.push(polyline([[x0, 3.05, z], [x1, 3.05, z]]))
  return new LineSegments(merge(parts), lineMat(INK, 0.7))
}
/** Gold markers on the pier: one per career step. */
function pierMarkers() {
  const parts: BufferGeometry[] = []
  for (let i = 0; i < 9; i++) {
    const z = 12 - (i + 1) * 7 + 3.5, pts: number[][] = []
    for (let k = 0; k <= 20; k++) { const a = (k / 20) * Math.PI * 2; pts.push([29 + Math.cos(a) * 0.6, 4.6, z + Math.sin(a) * 0.6]) }
    parts.push(polyline(pts))
  }
  return new LineSegments(merge(parts), lineMat(GOLD, 0.9))
}

/* the barrel — axis along x, from the take-off end (x = -34, near the camera) to the exit (x = +34).
 * Each ring is the wave's cross-section: up the face on the LEFT, over the top, and down the falling lip on
 * the RIGHT. Near the take-off end the lip has landed on the water (closed curtain); toward the exit it is
 * still in the air — less and less water falls. Dashes flow along the rings (water drawn up the face and
 * thrown over), and strands fall from the lip's edge. */
const TUBE_COMMON = /* glsl */ `
uniform float uTime;
const vec2 C = vec2(-18.0, 5.0); // (z, y) of the barrel's axis
// a point of the cross-section: u = 0 trough (left) → 1 lip edge; s = 0 take-off end → 1 exit
vec2 section(float u, float s) {
  float reach = mix(1.0, 0.36, smoothstep(0.0, 1.0, s));
  float phi = mix(4.15, mix(1.75, -0.95, reach), u);
  float r = mix(5.7, 4.5, s) * (1.0 - 0.2 * pow(u, 1.5)) * (1.0 + 1.3 * max(0.0, 0.12 - u));
  r *= 1.0 + 0.025 * sin(s * 31.0 + u * 7.0 + uTime * 1.6);
  return C + r * vec2(cos(phi), sin(phi));
}`
const TUBE_VS = /* glsl */ `${TUBE_COMMON}
attribute float aU;    // along the section (rings, streaks) or along the fall (strands)
attribute float aS;    // along the axis
attribute float aKind; // 0 face arc · 1 line along the barrel · 2 strand falling off the lip · 3 curtain (the lip coming down) · 4 trough water
varying float vU, vAlpha, vExit, vKind;
void main() {
  vec3 p = vec3(position.x, 0.0, 0.0);
  if (aKind > 3.5) {
    // the trough: water ahead of the face, drawn across and up into it (u: 0 where the curtain lands → 1 the foot of the face)
    vec2 foot = section(0.0, aS);
    p.z = mix(-13.0 - 1.5 * aS, foot.x, aU);
    p.y = mix(0.35, foot.y, aU) - 0.45 * sin(aU * 3.14159) + 0.08 * sin(aS * 40.0 + aU * 9.0 - uTime * 2.2);
  } else if (aKind < 1.5 || aKind > 2.5) {
    vec2 q = section(aU, aS);
    p.z = q.x; p.y = q.y;
  } else {
    vec2 tip = section(1.0, aS);
    // thrown slightly forward (+z) as it falls; lands on the water
    p.z = tip.x + aU * aU * 1.4; p.y = mix(tip.y, 0.15, aU);
  }
  vU = aU; vKind = aKind;
  vAlpha = smoothstep(0.0, 0.07, aS) * (1.0 - smoothstep(0.93, 1.0, aS));
  vExit = smoothstep(0.72, 1.0, aS);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`
const TUBE_FS = /* glsl */ `
uniform vec3 uInk, uGold;
uniform float uOpacity, uTime;
varying float vU, vAlpha, vExit, vKind;
void main() {
  float a;
  if (vKind < 0.5) {
    // water travelling round the section: dashes running up the face, over, down the lip
    float f = fract(vU * 6.0 - uTime * 0.7);
    a = 0.28 + 0.5 * smoothstep(0.0, 0.18, f) * (1.0 - smoothstep(0.45, 0.9, f));
    a *= 0.75 + 0.45 * smoothstep(0.55, 1.0, vU); // the lip reads strongest
  } else if (vKind < 1.5) {
    a = vU > 0.97 ? 1.0 : 0.34; // the lip's edge is the line that tells the story
  } else if (vKind > 3.5) {
    // the trough: dashes streaming toward the face — the water the wave keeps sucking up
    float f = fract(vU * 5.0 - uTime * 0.95);
    a = (0.22 + 0.5 * smoothstep(0.0, 0.2, f) * (1.0 - smoothstep(0.45, 0.85, f))) * (0.55 + 0.45 * vU);
  } else if (vKind > 2.5) {
    // the curtain: water pouring over the top and down the right side, dashes running downward
    float f = fract(vU * 9.0 - uTime * 1.25);
    a = 0.3 + 0.7 * smoothstep(0.0, 0.12, f) * (1.0 - smoothstep(0.35, 0.75, f));
  } else {
    float f = fract(vU * 4.0 - uTime * 1.5); // falling
    a = (0.25 + 0.6 * smoothstep(0.0, 0.2, f) * (1.0 - smoothstep(0.5, 0.85, f))) * (1.0 - vU * 0.6);
  }
  gl_FragColor = vec4(mix(uInk, uGold, vExit), a * vAlpha * uOpacity * (0.55 + 0.35 * vExit));
}`
function tubeGeometry(low: boolean) {
  const pos: number[] = [], au: number[] = [], as: number[] = [], kind: number[] = []
  const X0 = -34, X1 = 34
  const push = (s: number, u: number, k: number) => { pos.push(X0 + s * (X1 - X0), 0, 0); as.push(s); au.push(u); kind.push(k) }
  const TOP = 0.56 // where the face ends and the lip starts coming down
  const rings = low ? 22 : 34, around = low ? 18 : 26
  for (let i = 0; i <= rings; i++) {                         // the face and the ceiling
    const s = i / rings
    for (let k = 0; k < around; k++) { push(s, (k / around) * TOP, 0); push(s, ((k + 1) / around) * TOP, 0) }
  }
  const streaks = low ? 7 : 10
  for (let k = 0; k <= streaks; k++) {                       // lines along the face
    const u = (k / streaks) * TOP
    for (let i = 0; i < 90; i++) { push(i / 90, u, 1); push((i + 1) / 90, u, 1) }
  }
  for (let i = 0; i < 90; i++) { push(i / 90, 1, 1); push((i + 1) / 90, 1, 1) } // the lip's edge
  const troughs = low ? 22 : 34
  for (let i = 0; i <= troughs; i++) {                       // the trough, section by section
    const s = i / troughs
    for (let k = 0; k < 10; k++) { push(s, k / 10, 4); push(s, (k + 1) / 10, 4) }
  }
  for (const u of [0.15, 0.4, 0.62, 0.82]) {                 // and along the barrel
    for (let i = 0; i < 90; i++) { push(i / 90, u, 4); push((i + 1) / 90, u, 4) }
  }
  const sheets = low ? 50 : 96
  for (let k = 0; k < sheets; k++) {                         // the curtain: thick near you, thinning toward the exit
    const s = 0.94 * Math.pow(k / (sheets - 1), 1.75), n = 14
    for (let i = 0; i < n; i++) { push(s, TOP + (i / n) * (1 - TOP), 3); push(s, TOP + ((i + 1) / n) * (1 - TOP), 3) }
  }
  const strands = low ? 16 : 28
  for (let k = 0; k < strands; k++) {                        // falling water: dense near you, sparse toward the exit
    const s = 0.1 + 0.84 * Math.pow(k / (strands - 1), 1.7)
    for (let i = 0; i < 10; i++) { push(s, i / 10, 2); push(s, (i + 1) / 10, 2) }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('aU', new Float32BufferAttribute(au, 1))
  g.setAttribute('aS', new Float32BufferAttribute(as, 1))
  g.setAttribute('aKind', new Float32BufferAttribute(kind, 1))
  return g
}
/** The board riding the barrel: on its rail on the lower face, with a faint wake leaving the rail backward. */
const WAKE_VS = /* glsl */ `
attribute float aV;
varying float vV;
void main() { vV = aV; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`
const WAKE_FS = /* glsl */ `
uniform vec3 uInk;
uniform float uOpacity, uTime;
varying float vV;
void main() {
  float f = fract(vV * 5.0 - uTime * 2.4); // spray streaming off the rail, backward
  float a = (0.2 + 0.8 * smoothstep(0.0, 0.15, f) * (1.0 - smoothstep(0.35, 0.7, f))) * (1.0 - vV);
  gl_FragColor = vec4(uInk, a * uOpacity);
}`
function wake() {
  const pos: number[] = [], v: number[] = []
  // in the board's frame: nose +x, deck +y, the engaged (lower) rail at z = -0.9
  const starts = [[-2.6, -0.85], [-1.9, -0.95], [-1.1, -0.98], [-0.3, -0.97], [0.5, -0.92], [-2.9, -0.35]]
  starts.forEach(([x, z], j) => {
    const len = 5.5 + j * 0.9, n = 14
    for (let i = 0; i < n; i++) {
      const a = i / n, b = (i + 1) / n
      const P = (q: number) => [x - q * len, 0.05 + q * q * (0.9 + j * 0.15), z - q * (1.2 + j * 0.25)]
      pos.push(...P(a), ...P(b)); v.push(a, b)
    }
  })
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('aV', new Float32BufferAttribute(v, 1))
  return g
}
function exitRing() {
  const pts: number[][] = []
  for (let k = 0; k <= 48; k++) { const a = (k / 48) * Math.PI * 2; pts.push([34, 5 + Math.sin(a) * 3.1, -18 + Math.cos(a) * 3.1]) }
  return new LineSegments(polyline(pts), new LineBasicMaterial({ color: GOLD, transparent: true, opacity: 0, depthWrite: false }))
}

function seabed(low: boolean) {
  const parts: number[] = []
  const step = low ? 3 : 2.2
  for (let z = -140; z <= 20; z += step) {
    for (let x = -120; x < 120; x += 3) {
      const y = (xx: number) => -16 + Math.sin(z * 1.1 + Math.sin(xx * 0.05) * 2) * 0.28 + Math.sin(xx * 0.03 + z * 0.02) * 1.2
      parts.push(x, y(x), z, x + 3, y(x + 3), z)
    }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(parts, 3))
  const m = new LineSegments(g, lineMat(INK, 0))
  const rocks = new Group()
  for (const [x, z, r] of [[-14, -30, 2.4], [-9, -36, 1.2], [18, -48, 3.1], [6, -22, 1.4], [-30, -60, 2.8]]) {
    const rock = new LineSegments(new EdgesGeometry(new IcosahedronGeometry(r, 0)), lineMat(INK, 0))
    rock.position.set(x, -15.5, z); rock.scale.y = 0.55; rocks.add(rock)
  }
  return { bed: m, rocks }
}

function sunRing() {
  const pts: number[][] = []
  for (let k = 0; k <= 64; k++) { const a = (k / 64) * Math.PI * 2; pts.push([Math.cos(a) * 16, Math.sin(a) * 16, 0]) }
  const inner: number[][] = []
  for (let k = 0; k <= 64; k++) { const a = (k / 64) * Math.PI * 2; inner.push([Math.cos(a) * 12, Math.sin(a) * 12, 0]) }
  return new LineSegments(merge([polyline(pts), polyline(inner)]), new LineBasicMaterial({ color: GOLD, transparent: true, opacity: 0.8, depthWrite: false }))
}

function stars(low: boolean) {
  const n = low ? 900 : 2200, pos = new Float32Array(n * 3)
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < n; i++) {
    const th = rnd() * Math.PI * 2, ph = Math.acos(rnd() * 0.95), r = 420
    pos[i * 3] = Math.sin(ph) * Math.cos(th) * r; pos[i * 3 + 1] = Math.cos(ph) * r * 0.9 + 10; pos[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * r - 80
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3))
  return new Points(g, new PointsMaterial({ color: MOON, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false }))
}

function dunes() {
  const parts: BufferGeometry[] = []
  for (let k = 0; k < 9; k++) {
    const z = 13 + k * 2.6, pts: number[][] = []
    for (let x = -190; x <= 190; x += 4) pts.push([x, 0.3 + k * 0.35 + Math.sin(x * 0.04 + k) * 0.5 * (k / 9), z + Math.sin(x * 0.02 + k * 2) * 1.2])
    parts.push(polyline(pts))
  }
  return new LineSegments(merge(parts), lineMat(INK, 0.35))
}

/* ---------------------------------------------------------------- camera path */
interface Key { p: [number, number, number]; t: [number, number, number]; fov: number }
const KEYS: Key[] = [
  { p: [0, 24, 42], t: [0, 1, -90], fov: 50 },        // 0 dawn, over the ocean
  { p: [0, 4.4, 21], t: [0, -2.2, -30], fov: 46 },    // 1 line-up
  { p: [12, 12, 27], t: [30, -1, -42], fov: 50 },     // 2 along the pier
  { p: [-40, 8, 7], t: [2, 4.5, -18], fov: 48 },      // 3 the wave curls (3/4 from the channel, looking down the line)
  { p: [-28, 5.4, -19.4], t: [34, 3.6, -17.6], fov: 62 }, // 4 inside the barrel (behind and above the rider)
  { p: [0, -7.5, 12], t: [0, -17, -30], fov: 54 },    // 5 under water
  { p: [-2, 2.4, 28], t: [22, 14, -16], fov: 56 },    // 6 night, lighthouse and stars
]

/* ---------------------------------------------------------------- the world */
// portrait framing (phones): keep the horizontal field of a screen this wide, at most this wide a vertical
// field, and lift the subject by this share of the screen height (it sits above the text card)
const PORTRAIT_ASPECT = 0.78, PORTRAIT_MAX_FOV = 78, PORTRAIT_LIFT = 0.2
/** Where a narrow screen needs its own framing (only these keys change; the path stays the same story). */
const PORTRAIT_KEYS: Partial<Key>[] = [
  {},
  { p: [3.5, 4.4, 22], t: [3.5, -2.2, -30] },   // 1 line-up: the floating board comes into the frame
  {},
  {},
  {},
  {},
  { t: [19, 5, 4] },                             // 6 night: turn toward the lighthouse
]

/** Give the main thread back between building steps, so the build is many short tasks, not one long one. */
const breathe = () => {
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler
  return s?.yield ? s.yield() : new Promise<void>(r => setTimeout(r, 0))
}

export async function createWorld(canvas: HTMLCanvasElement, opts: { reduced: boolean; low: boolean }): Promise<World> {
  const renderer = new WebGLRenderer({ canvas, antialias: !opts.low, alpha: false, powerPreference: 'high-performance' })
  const dpr = Math.min(devicePixelRatio, opts.low ? 1 : innerWidth <= 760 ? 1.25 : 1.5) // phones: dense screens, small GPUs
  renderer.setPixelRatio(dpr)
  const scene = new Scene()
  const camera = new PerspectiveCamera(50, 1, 0.2, 900)
  await breathe()

  const oceanMat = new ShaderMaterial({
    vertexShader: OCEAN_VS, fragmentShader: OCEAN_FS, transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uSwell: { value: 1 }, uBig: { value: 0 }, uBigZ: { value: -60 }, uRip: { value: new Vector3(0, 0, -99) }, uInk: { value: INK.clone() }, uGold: { value: GOLD.clone() }, uOpacity: { value: 0.32 } },
  })
  const ocean = new LineSegments(oceanGeometry(opts.low), oceanMat)
  ocean.frustumCulled = false
  await breathe()
  const tubeMat = new ShaderMaterial({
    vertexShader: TUBE_VS, fragmentShader: TUBE_FS, transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uInk: { value: INK.clone() }, uGold: { value: GOLD.clone() }, uOpacity: { value: 0 } },
  })
  const tube = new LineSegments(tubeGeometry(opts.low), tubeMat); tube.frustumCulled = false
  await breathe()
  const exit = exitRing()
  // the rider's board in the barrel: low on the face, on its rail, deck turned to the tube's axis
  const wakeMat = new ShaderMaterial({ vertexShader: WAKE_VS, fragmentShader: WAKE_FS, transparent: true, depthWrite: false,
    uniforms: { uInk: { value: INK.clone() }, uOpacity: { value: 0 }, uTime: { value: 0 } } })
  const rider = surfboard(true); rider.add(new LineSegments(wake(), wakeMat))
  rider.position.set(-11, -0.1, -19.6); rider.rotation.set(-0.3, -0.34, 0, 'YXZ'); rider.scale.setScalar(1.05) // low in the pocket, racing down the line toward the exit, face-side rail engaged
  const house = lighthouse(); house.position.set(24, 1.2, 10)
  const lightBeam = beam(); lightBeam.position.set(24, 17.5, 10)
  const board = surfboard(); board.position.set(5, 0, 11); board.scale.setScalar(1.7)
  const thePier = pier(), markers = pierMarkers()
  await breathe()
  const sea = seabed(opts.low)
  await breathe()
  const sky = stars(opts.low)
  const sand = dunes()
  const sun = sunRing(); sun.position.set(-40, 14, -250)
  scene.add(ocean, sand, house, lightBeam, board, thePier, markers, tube, exit, rider, sea.bed, sea.rocks, sky, sun)


  const curves = (keys: Key[]) => [new CatmullRomCurve3(keys.map(k => new Vector3(...k.p)), false, 'centripetal'), new CatmullRomCurve3(keys.map(k => new Vector3(...k.t)), false, 'centripetal')]
  const [landP, landT] = curves(KEYS)
  const [portP, portT] = curves(KEYS.map((k, i) => ({ ...k, ...PORTRAIT_KEYS[i] })))
  let pathP = landP, pathT = landT

  let target = 0, cur = 0, px = 0, py = 0, cpx = 0, cpy = 0
  let intro = opts.reduced ? 0 : 1 // 1 → 0: the opening dive from the sky
  let W = 1, H = 1, raf = 0, visible = true, paused = false, still = false, time = 0, last = performance.now(), drawn = 0
  const bg = new Color(), ink = new Color(), off = new Vector3(), vP = new Vector3(), vT = new Vector3()

  const resize = () => {
    W = canvas.clientWidth; H = canvas.clientHeight
    renderer.setSize(W, H, false)
    camera.aspect = W / H
    // like veramen: the subject sits right of centre on wide screens, the text lives on the left;
    // phones: the subject goes up into the top half, the text card owns the bottom
    if (W > 900) camera.setViewOffset(W, H, -W * 0.16, 0, W, H)
    else if (W / H < 0.9) camera.setViewOffset(W, H, 0, H * PORTRAIT_LIFT, W, H)
    else camera.clearViewOffset()
    ;[pathP, pathT] = W / H < 0.9 ? [portP, portT] : [landP, landT]
    camera.fov = fovFor(curFov); camera.updateProjectionMatrix()
  }
  /** The keyframes' FOVs are tuned for a landscape screen. In portrait, keep (most of) their horizontal
   *  field instead of their vertical one, or the wave and the barrel get cropped at the sides. */
  let curFov = KEYS[0].fov
  const fovFor = (fov: number) => {
    const a = W / H
    if (a >= 0.9) return fov
    const v = 2 * Math.atan(Math.tan((fov * Math.PI) / 360) * (PORTRAIT_ASPECT / a)) * (180 / Math.PI)
    return Math.min(PORTRAIT_MAX_FOV, Math.max(fov, v))
  }

  const frame = (now: number) => {
    // rAF stamps the frame start, which can precede the performance.now() taken in kick(): never let dt go negative
    const dt = clamp((now - last) / 1000, 0, 0.05); last = now
    if (!opts.reduced && !still) time += dt
    cur += (target - cur) * (opts.reduced ? 1 : 1 - Math.exp(-dt * 7))
    if (Math.abs(target - cur) < 0.0005) cur = target
    cpx += (px - cpx) * Math.min(1, dt * 2.5); cpy += (py - cpy) * Math.min(1, dt * 2.5)

    // camera along the path, eased inside each chapter so it settles exactly on a keyframe
    const i = clamp(Math.floor(cur), 0, KEYS.length - 2), f = clamp(cur - i) // linear: the easing belongs to the scroll move, so far trips glide through the chapters in between
    const u = (i + f) / (KEYS.length - 1)
    const pos = pathP.getPoint(u, vP), look = pathT.getPoint(u, vT)
    const fov = KEYS[i].fov + (KEYS[i + 1].fov - KEYS[i].fov) * f
    const t = i + f
    intro = Math.max(0, intro - dt / 2.6)
    const dive = smoother(intro)
    camera.position.copy(pos).add(off.set(cpx * 1.2, -cpy * 0.6 + dive * 70, dive * 40))
    camera.lookAt(look.x + cpx * 2.5, look.y - cpy * 1.5, look.z)
    curFov = fov
    const want = fovFor(fov)
    if (Math.abs(camera.fov - want) > 0.01) { camera.fov = want; camera.updateProjectionMatrix() }

    // per-chapter states
    const night = clamp((t - 5.25) / 0.7), under = bump(t, 4.4, 5, 5.4, 5.85)
    bg.copy(IVORY).lerp(SAND, under * 0.9).lerp(NIGHT, night)
    renderer.setClearColor(bg)
    ink.copy(INK).lerp(MOON, night)
    oceanMat.uniforms.uTime.value = time
    oceanMat.uniforms.uSwell.value = 1 + bump(t, 0.4, 1, 1.4, 2.2) * 0.4 - under * 0.3
    oceanMat.uniforms.uBig.value = bump(t, 2.2, 3, 3.5, 4.1) * 0.6
    oceanMat.uniforms.uBigZ.value = -40 + clamp((t - 2.2) / 1.8) * 30
    oceanMat.uniforms.uInk.value.copy(ink)
    oceanMat.uniforms.uOpacity.value = (0.32 + (1 - clamp(t)) * 0.1 + night * 0.12) * (1 - bump(t, 3.6, 4, 4.3, 4.6) * 0.93) * (1 - under * 0.6)
    tubeMat.uniforms.uTime.value = time
    tubeMat.uniforms.uInk.value.copy(ink)
    tubeMat.uniforms.uOpacity.value = bump(t, 2.3, 2.95, 4.25, 4.7)
    ;(exit.material as LineBasicMaterial).opacity = bump(t, 3.6, 4, 4.2, 4.6) * (0.75 + 0.25 * Math.sin(time * 2))
    const bedA = bump(t, 4.3, 4.9, 5.4, 5.9)
    ;(sea.bed.material as LineBasicMaterial).opacity = bedA * 0.38
    sea.rocks.children.forEach(r => { ((r as LineSegments).material as LineBasicMaterial).opacity = bedA * 0.7 })
    ;(sky.material as PointsMaterial).opacity = night
    const beamA = 0.08 + night * 0.85
    ;(lightBeam.material as LineBasicMaterial).opacity = beamA * (t < 0.6 || t > 5 ? 1 : 0.25)
    lightBeam.rotation.y = time * 0.6
    const houseA = (1 - bump(t, 1.2, 1.7, 2.3, 2.8)) * (1 - bump(t, 3.5, 3.9, 5.3, 5.8))
    house.children.forEach(c => { const m = (c as LineSegments).material as LineBasicMaterial; m.color.copy(ink); m.opacity = 0.8 * houseA })
    ;(sun.material as LineBasicMaterial).opacity = (1 - clamp(t / 1.2)) * 0.8
    tube.visible = tubeMat.uniforms.uOpacity.value > 0.005
    exit.visible = (exit.material as LineBasicMaterial).opacity > 0.005
    // the rider shows in the Projects chapter only, from inside the barrel
    const rA = bump(t, 3.55, 3.95, 4.3, 4.65)
    rider.visible = rA > 0.005
    if (rider.visible) {
      rider.position.y = -0.1 + Math.sin(time * 1.7) * 0.05
      rider.rotation.x = -0.3 + Math.sin(time * 1.1) * 0.025
      rider.children.forEach(c => { const m = (c as LineSegments).material; if (m instanceof LineBasicMaterial) { m.opacity = (m.color.equals(GOLD) ? 0.95 : 0.95) * rA; if (!m.color.equals(GOLD)) m.color.copy(ink) } })
      wakeMat.uniforms.uOpacity.value = rA * 0.55; wakeMat.uniforms.uTime.value = time; wakeMat.uniforms.uInk.value.copy(ink)
    }
    sea.bed.visible = sea.rocks.visible = bedA > 0.005
    sky.visible = night > 0.005
    house.visible = houseA > 0.005
    sun.visible = t < 1.2
    sun.lookAt(camera.position)
    ;(sand.material as LineBasicMaterial).color.copy(ink)
    // the board floats in the line-up and rides the swell
    const bA = bump(t, 0.3, 0.85, 1.35, 1.9)
    board.visible = bA > 0.01
    if (board.visible) {
      const s = oceanMat.uniforms.uSwell.value
      board.position.y = swellAt(board.position.x, board.position.z, time, s) + 0.15
      const dz = swellAt(board.position.x, board.position.z + 1, time, s) - swellAt(board.position.x, board.position.z - 1, time, s)
      board.rotation.set(0, -0.5 + Math.sin(time * 0.3) * 0.08, 0); board.rotation.x = -dz * 0.35
      board.children.forEach(c => { ((c as LineSegments).material as LineBasicMaterial).opacity = bA * 0.9 })
    }
    const pA = bump(t, 1.2, 1.8, 2.35, 2.9)
    ;(thePier.material as LineBasicMaterial).opacity = (0.15 + pA * 0.55) * (1 - bump(t, 2.5, 2.95, 5.2, 5.7)) // not inside the wave
    ;(thePier.material as LineBasicMaterial).color.copy(ink)
    ;(markers.material as LineBasicMaterial).opacity = pA * (0.6 + 0.4 * Math.sin(time * 2.4))
    markers.visible = pA > 0.005

    // straight to the screen, in sRGB — no colour shift while moving
    renderer.render(scene, camera)
  }

  // frame governor: if the device can't hold the pace while things move, render fewer pixels (never below 0.75)
  let dprNow = dpr, lastLoop = 0, gaps: number[] = []
  const govern = (now: number, moving: boolean) => {
    if (moving && lastLoop) {
      gaps.push(now - lastLoop)
      if (gaps.length >= 90) {
        const median = gaps.sort((a, b) => a - b)[45]; gaps = []
        if (median > 22 && dprNow > 0.8) { dprNow = Math.max(0.75, dprNow - 0.25); renderer.setPixelRatio(dprNow); resize() }
      }
    }
    lastLoop = moving ? now : 0
  }
  let ripT = -99
  const ray = new Raycaster(), ndc = new Vector2(), seaPlane = new Plane(new Vector3(0, 1, 0), 0), hit = new Vector3()

  const loop = (now: number) => {
    raf = 0
    if (paused) return
    const moving = Math.abs(target - cur) > 0.0005 || intro > 0 || Math.abs(px - cpx) + Math.abs(py - cpy) > 0.002 || time - ripT < 5
    govern(now, moving)
    if (moving || now - drawn > 31) { frame(now); drawn = now }
    if (visible && !document.hidden && (!(opts.reduced || still) || moving)) raf = requestAnimationFrame(loop)
  }
  let dead = false
  const kick = () => { if (!raf && !dead && !paused) { last = performance.now(); raf = requestAnimationFrame(loop) } }
  const onVis = () => kick()
  let ro: ResizeObserver | null = null, io: IntersectionObserver | null = null

  /** Free everything on the GPU: geometries, materials, the render target. */
  const dispose = () => {
    dead = true
    cancelAnimationFrame(raf); ro?.disconnect(); io?.disconnect(); document.removeEventListener('visibilitychange', onVis)
    const free = (o: { geometry?: { dispose(): void }; material?: { dispose(): void } | { dispose(): void }[] }) => {
      o.geometry?.dispose()
      ;(Array.isArray(o.material) ? o.material : o.material ? [o.material] : []).forEach(m => m.dispose())
    }
    scene.traverse(o => free(o as Mesh))
    renderer.dispose() // no forceContextLoss(): a remount (HMR) reuses this same canvas
  }

  try {
    resize()
    // compile every program off the main thread where the driver allows it (KHR_parallel_shader_compile)
    await breathe()
    try { await renderer.compileAsync(scene, camera) } catch { /* older drivers: the first frame compiles */ }
    await breathe()
    frame(performance.now())
  } catch (e) { dispose(); throw e } // a half-built world must not keep a context and observers alive

  ro = new ResizeObserver(() => { resize(); kick() }); ro.observe(canvas)
  document.addEventListener('visibilitychange', onVis)
  io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; kick() }); io.observe(canvas)

  return {
    setProgress(t) { if (Number.isFinite(t)) target = clamp(t, 0, KEYS.length - 1); kick() },
    setPointer(x, y) { px = x; py = y; kick() },
    setStill(on) { still = on; if (on) intro = 0; kick() },
    pause(on) { paused = on; if (on) { cancelAnimationFrame(raf); raf = 0 } else kick() },
    ripple(x, y) {
      if (opts.reduced || still || paused) return false
      ndc.set((x / W) * 2 - 1, -(y / H) * 2 + 1)
      ray.setFromCamera(ndc, camera)
      if (!ray.ray.intersectPlane(seaPlane, hit) || hit.distanceTo(camera.position) > 150) return false
      ripT = time
      oceanMat.uniforms.uRip.value.set(hit.x, hit.z, time)
      kick()
      return true
    },
    dispose,
  }
}
