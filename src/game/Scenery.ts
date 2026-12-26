import { Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending, PlaneGeometry, ShaderMaterial, Sphere } from 'three'
import type { Texture } from 'three'
import { mulberry32 } from '../sim/Noise.ts'
import { HALF, SHEET } from '../sim/Path.ts'
import { FINE, fieldOf } from '../sim/Sheets.ts'
import type { Sheet, SheetId } from '../sim/Sheets.ts'
import { LAY, paper, uniform } from './Look.ts'
import { soak } from './Paint.ts'
import type { Paint } from './Paint.ts'
import type { Paper } from './Paper.ts'

const SHAPES = ['blob', 'disc', 'ring', 'leaf', 'roof', 'boat', 'star', 'tent', 'bun', 'cake'] as const
type Shape = typeof SHAPES[number]
/** A painted shape, cut out of paper and held a little way above the sheet. */
interface Piece { shape: Shape; x: number; z: number; /** height (m) */ y: number; /** half its size (m) */ r: number; turn: number; a: string; b: string }
type Make = (x: number, z: number, r: number, random: () => number) => Piece[]

const SHAPE = `
/** How far inside the shape a spot is, in halves of its size, and which of its two colours it has. */
vec2 shape(float kind, vec2 q, float wob, float seed) {
  float r = length(q), a = atan(q.y, q.x);
  if (kind < .5) return vec2(1. - r * (1. + .13 * sin(a * 3. + seed) + .09 * sin(a * 5. + seed * 2.)) + wob * 1.1, wob * 1.6 + .5);
  if (kind < 1.5) return vec2(1. - r, 0.);
  if (kind < 2.5) return vec2(.17 - abs(r - .82), 0.);
  if (kind < 3.5) { float w = .46 * (1. - q.y * q.y); return vec2(w - abs(q.x + .1 * q.y * q.y), smoothstep(.05, .02, abs(q.x + .1 * q.y * q.y)) + smoothstep(.05, .0, abs(fract(q.y * 4. + abs(q.x) * 2.) - .5)) * .5); }
  if (kind < 4.5) return vec2(min(1. - abs(q.x), .72 - abs(q.y)), step(0., q.y) * .75 + smoothstep(.09, .03, abs(q.y)) * .3 + step(.9, fract(q.y * 5.5 + .5)) * .22 + step(.93, fract(q.x * 3.5 + floor(q.y * 5.5 + .5) * .5)) * .22);
  if (kind < 5.5) { float w = .36 * (1. - pow(abs(min(q.y + .25, 0.)) / .76, 2.)) * step(-1.01, q.y); float i = min(w - abs(q.x), .92 - q.y); return vec2(i, step(.12, i) * step(.05, abs(fract(q.y * 1.7) - .5))); }
  if (kind < 6.5) return vec2(.72 + .26 * cos(a * 5.) - r, 0.);
  if (kind < 7.5) return vec2(1. - r + .05 * abs(sin(a * 6.)) - .05, step(0., sin(a * 6.)) * step(.1, r));
  if (kind < 8.5) return vec2(min(1. - r, r - .3), step(.0, .82 + wob * .25 - r) * step(.42, r));
  return vec2(1. - r - .045 * cos(a * 14.), step(r, .74 + .05 * sin(a * 5. + seed)));
}`
const VERTEX = `
attribute vec4 place; attribute vec4 how; attribute vec3 inkA; attribute vec3 inkB; uniform float shadow; uniform float level;
varying vec2 q; varying vec2 p; varying float size; varying float kind; varying float seed; varying vec3 vA; varying vec3 vB; varying float full; varying vec2 ground;
uniform sampler2D bloom;
void main() {
  q = position.xy * 1.6; size = place.w; kind = how.x; seed = how.z; vA = inkA; vB = inkB;
  float c = cos(how.y), s = sin(how.y); vec2 at = vec2(c * q.x - s * q.y, s * q.x + c * q.y) * size;
  full = texture2D(bloom, place.xz / vec2(${SHEET.w}., ${SHEET.h}.)).r;
  vec3 w = vec3(place.x + at.x, place.y * (1. - .97 * level), place.z + at.y); ground = w.xz; p = w.xz + seed * 7.;
  if (shadow > .5) w = vec3(w.x + w.y * .45, .02, w.z + w.y * .7);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
}`
const FRAGMENT = `
varying vec2 q; varying vec2 p; varying float size; varying float kind; varying float seed; varying vec3 vA; varying vec3 vB; varying float full; varying vec2 ground;
uniform vec3 sheet; uniform float shadow; uniform float over;
${LAY}
${SHAPE}
void main() {
  vec4 rough = texture2D(noise, p / 9.), fine = texture2D(noise, p / 2.3 + .37), broad = texture2D(noise, p / 31.);
  float wob = kind < .5 ? ragged(p * clamp(3.4 / size, 1., 1.8)) * .5 / max(size * .4, 1.) : (rough.b - .5) * .4; vec2 s = shape(kind, q, wob, seed);
  float in_ = s.x * size + (kind < .5 ? 0. : (rough.b - .5) * .16 + (rough.g - .5) * .06);
  if (shadow > .5) { gl_FragColor = vec4(.1, .1, .12, smoothstep(-.35, .55, in_) * .3); return; }
  float a = smoothstep(-.02, .05, in_); if (a < .01) discard;
  // A thin white edge is left round the paint, and it starts pale: the colour comes with the race.
  float gap = .1 + .05 * size * .3, wet = in_ - gap - (rough.b - .5) * .12;
  float body = smoothstep(-.02, .06, wet) * (.78 + (broad.a - .5) * .5 + (rough.a - .5) * .3 + (1. - smoothstep(0., .22, wet)) * .4 + smoothstep(.025, .0, abs(broad.b - .5)) * .2);
  vec3 col = lay(sheet, mix(vA, vB, clamp(s.y, 0., 1.)) * body * mix(.34, 1.05, smoothstep(.05, .75, full)));
  float line = smoothstep(.05, .015, abs(in_ - gap * .55 + (fine.g - .5) * .1));
  col = mix(col, dark > .5 ? vec3(.9) : vec3(.33, .31, .3), line * .28);
  if (over > .5) col = lay(col, paintAt(ground).rgb);
  col *= 1. + tooth(p) * (dark > .5 ? .2 : .13);
  gl_FragColor = vec4(col, a);
}`

const GREENS = ['#5b9159', '#2f7d68', '#8aa84a', '#1f6b60'], AUTUMN = ['#ecb22c', '#f0851b', '#d6195a']
const one = <T>(from: readonly T[], random: () => number) => from[Math.floor(random() * from.length)]!
/** Leaves on leaves: a wide pale patch with one or two darker ones above it. */
const tree = (colours: readonly string[]): Make => (x, z, r, random) => {
  const a = one(colours, random), b = one(colours, random), n = r > 3 ? 3 : 2
  return Array.from({ length: n }, (_, i) => ({ shape: 'blob', x: x + (random() - 0.5) * r * 0.3 * i, z: z + (random() - 0.5) * r * 0.3 * i, y: 0.5 + i * Math.min(1, r * 0.28), r: r * (1 - i * 0.3), turn: random() * 6, a: i ? b : a, b: i ? a : b }))
}
const flat = (shape: Shape, y: number, a: readonly string[], b: readonly string[], square = false): Make => (x, z, r, random) => [{ shape, x, z, y, r, turn: square ? Math.floor(random() * 4) * Math.PI / 2 + (random() - 0.5) * 0.3 : random() * 6.28, a: one(a, random), b: one(b, random) }]
const house: Make = flat('roof', 1.3, ['#d9704a', '#cf5a5a', '#d98f3f'], ['#8f2f3f', '#a0402f'], true)
const cup: Make = (x, z, r) => [
  { shape: 'disc', x, z, y: 0.4, r, turn: 0, a: '#bcd3d8', b: '#bcd3d8' }, { shape: 'ring', x, z, y: 0.7, r: r * 0.93, turn: 0, a: '#0f7f8c', b: '#0f7f8c' },
  { shape: 'ring', x: x + r * 0.66, z, y: 1.6, r: r * 0.24, turn: 0, a: '#0f7f8c', b: '#0f7f8c' }, { shape: 'disc', x, z, y: 2.6, r: r * 0.62, turn: 0, a: '#5fa9b2', b: '#5fa9b2' }, { shape: 'disc', x, z, y: 3, r: r * 0.52, turn: 0, a: '#b8622a', b: '#b8622a' }, { shape: 'blob', x: x - r * 0.12, z: z - r * 0.1, y: 3.05, r: r * 0.2, turn: 2, a: '#ecb22c', b: '#f0c86a' },
]
/** What's on each sheet: fixed pieces, then how to fill the rest, from big to small. */
const SETS: Record<SheetId, { fixed?: [Make, number, number, number][]; fill: [Make, most: number, least: number, count: number][] }> = {
  'first-wash': { fill: [[tree(GREENS), 6, 3.4, 9], [house, 2.6, 2, 5], [tree([...GREENS, ...AUTUMN]), 3.2, 1.3, 34]] },
  teacup: { fixed: [[cup, 47, 48, 21]], fill: [[flat('bun', 0.9, ['#f0c07a'], ['#d6195a', '#8a4a2a']), 3.8, 2.4, 7], [flat('cake', 0.8, ['#e0a050'], ['#f0c890', '#c87838']), 2.8, 1.5, 12], [flat('leaf', 0.4, ['#7aa05a'], ['#3f7a4a']), 2, 1.1, 18]] },
  'figure-of-ate': { fixed: [[flat('bun', 1.4, ['#f0c07a'], ['#d6195a']), 27, 48, 9], [flat('bun', 1.4, ['#f0c07a'], ['#1fa971']), 101, 48, 9]], fill: [[flat('cake', 1, ['#e8a84a'], ['#f3d08a', '#d6195a']), 5, 2.6, 12], [flat('bun', 0.8, ['#f0c07a'], ['#8a4a2a', '#0f7f8c', '#ecb22c']), 3, 1.6, 14], [flat('disc', 0.4, AUTUMN, AUTUMN), 0.8, 0.5, 22]] },
  greenhouse: { fill: [[tree(GREENS), 5, 2.6, 8], [flat('leaf', 1.3, ['#4f9a5a', '#1fa971', '#8fae52'], ['#1f5f4a', '#2f7f5a']), 4.6, 2, 50], [flat('leaf', 0.6, ['#8fae52', '#ecb22c'], ['#4f7f3a']), 2.2, 1, 40], [flat('blob', 0.5, AUTUMN, AUTUMN), 0.9, 0.5, 26]] },
  harbour: { fixed: [[flat('boat', 0.9, ['#d6195a'], ['#f3d8a0']), 40, 36, 7]], fill: [[flat('boat', 0.8, ['#d6195a', '#0f7f8c', '#f0851b', '#17355e'], ['#f3d8a0', '#e8c890']), 5, 2.6, 14], [house, 2.8, 1.9, 9], [tree(['#8fc0c8', '#6fa8b8']), 3.4, 1.4, 22]] },
  'ink-well': { fill: [[flat('star', 1.6, ['#ecb22c', '#f0851b'], ['#ecb22c']), 5, 3, 7], [flat('star', 1, ['#ecb22c', '#1fa971', '#d6195a'], ['#ecb22c']), 2.6, 1.2, 22], [flat('disc', 0.5, ['#0f7f8c', '#ecb22c'], ['#ecb22c']), 0.8, 0.35, 40]] },
  'big-top': { fixed: [[flat('tent', 3, ['#d6195a'], ['#f8e6b8']), 90, 34, 9.5]], fill: [[flat('tent', 1.8, ['#d6195a', '#0f7f8c', '#f0851b'], ['#f8e6b8']), 5.4, 2.4, 12], [flat('star', 0.7, AUTUMN, AUTUMN), 1.6, 0.9, 20], [flat('disc', 0.9, ['#d6195a', '#1fa971', '#0f7f8c', '#ecb22c'], AUTUMN), 1, 0.6, 26]] },
  'blank-page': { fill: [] },
}

function setOut(sheet: Sheet) {
  const random = mulberry32(sheet.name.length * 97 + 5), field = fieldOf(sheet), set = SETS[sheet.id], taken: [x: number, z: number, r: number][] = [], pieces: Piece[] = []
  const add = (make: Make, x: number, z: number, r: number) => { taken.push([x, z, r]); pieces.push(...make(x, z, r, random)) }
  for (const [make, x, z, r] of set.fixed ?? []) add(make, x, z, r)
  for (const [make, most, least, count] of set.fill) for (let n = 0, tries = 0; n < count && tries < 1400; tries++) {
    const x = 5 + random() * (SHEET.w - 10), z = 5 + random() * (SHEET.h - 12), clear = field[Math.floor(z * FINE) * SHEET.w * FINE + Math.floor(x * FINE)]! - HALF - 0.9
    const room = Math.min(clear, x - 4, z - 4, SHEET.w - 4 - x, SHEET.h - 6.4 - z, ...taken.map(([a, b, c]) => Math.hypot(a - x, b - z) - c * 0.94))
    if (room < least) continue
    add(make, x, z, Math.min(most, room) * (0.82 + 0.18 * random())); n++
  }
  return pieces.sort((a, b) => a.y - b.y)
}

/** Trees, boats, cakes and tents: flat shapes lifted off the page, so that the tilt of the camera gives them some depth. */
export class Scenery {
  readonly group = new Group()
  private parts: { dispose(): void }[] = []
  private wet = uniform<Texture | null>(null)
  /** 1 once paint goes over the scenery too, and not only over the paper. */
  readonly over = uniform(0)
  private paint: Paint
  /** `level` lays it all flat, to be driven over and painted on. */
  constructor(sheet: Sheet, paint: Paint, { bloom }: Paper, level: boolean) {
    this.paint = paint; this.over.value = level ? 1 : 0
    const pieces = setOut(sheet)
    if (!pieces.length) return
    const quad = new PlaneGeometry(2, 2), shape = new InstancedBufferGeometry(), array = (n: number, f: (p: Piece, i: number) => number[]) => new InstancedBufferAttribute(Float32Array.from(pieces.flatMap(f)), n)
    shape.index = quad.index; shape.setAttribute('position', quad.getAttribute('position'))
    shape.setAttribute('place', array(4, p => [p.x, p.y, p.z, p.r])); shape.setAttribute('how', array(4, (p, i) => [SHAPES.indexOf(p.shape), p.turn, i * 1.37 % 6, 0])); shape.setAttribute('inkA', array(3, p => soak(p.a))); shape.setAttribute('inkB', array(3, p => soak(p.b)))
    shape.boundingSphere = new Sphere(undefined, 400)
    const make = (shadow: number) => new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { noise: uniform(paint.noise), bloom: uniform(bloom), dark: uniform(sheet.dark ? 1 : 0), sheet: paper(!!sheet.dark), shadow: uniform(shadow), level: uniform(level ? 1 : 0), over: this.over, dry: uniform(paint.dry.texture), wet: this.wet }, transparent: true, depthWrite: false, blending: NormalBlending })
    for (const s of [1, 0]) { const material = make(s), mesh = new Mesh(shape, material); material.side = 2; mesh.renderOrder = s ? 1 : level ? 1.5 : 4; this.group.add(mesh); this.parts.push(material) }
    this.parts.push(shape, quad)
  }
  update() { this.wet.value = this.paint.wet.texture }
  dispose() { this.group.removeFromParent(); for (const p of this.parts) p.dispose() }
}
