import { BoxGeometry, BufferAttribute, CanvasTexture, Color, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MultiplyBlending, PlaneGeometry, ShaderMaterial, Shape, SphereGeometry, Vector2 } from 'three'
import type { BufferGeometry } from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { CAR } from '../sim/Car.ts'
import { smooth } from '../sim/Noise.ts'
import { GATE } from '../sim/Race.ts'
import type { Pot, PotKind, Racer } from '../sim/Race.ts'
import { PIGMENTS } from '../sim/Tank.ts'
import { ICONS } from './Icons.ts'

const CREAM = '#fff6e4', BLACK = '#1d1c20'
/** Gives every corner of a shape one colour, so that a whole car is one mesh. */
function tint(g: BufferGeometry, hex: string) {
  const c = new Color(hex), n = g.getAttribute('position').count, data = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) c.toArray(data, i * 3)
  g.deleteAttribute('uv'); g.setAttribute('color', new BufferAttribute(data, 3))
  return g.index ? g : mergeVertices(g)
}
/** A flat outline with rounded edges, lying down, whose top is at `y`. Corners are given for the right-hand side, from the nose back. */
function slab(half: [x: number, z: number][], y: number, high: number, round: number) {
  const s = new Shape(), all = [...half, ...[...half].reverse().map(([x, z]) => [-x, z] as [number, number])]
  s.moveTo(all[0]![0], all[0]![1]); s.splineThru([...all.slice(1), all[0]!].map(([x, z]) => new Vector2(x, z)))
  const g = new ExtrudeGeometry(s, { depth: Math.max(0.01, high - round * 2), bevelSize: round, bevelThickness: round, bevelSegments: 4, curveSegments: 10 })
  g.rotateX(Math.PI / 2); g.translate(0, y - round, 0); g.deleteAttribute('uv'); g.deleteAttribute('normal')
  const smoothed = mergeVertices(g, 0.001); smoothed.computeVertexNormals()
  return smoothed
}

let wheel: BufferGeometry | undefined
/** An enamel racing car, like a tin toy: pointed towards the top of the page. */
function body(hex: string) {
  wheel ??= tint(new CylinderGeometry(0.31, 0.31, 0.3, 18).rotateZ(Math.PI / 2), BLACK)
  const hull = slab([[0.16, -1.34], [0.4, -1.2], [0.5, -0.6], [0.6, 0], [0.62, 0.62], [0.5, 1.14], [0.2, 1.24]], 0.78, 0.56, 0.17), at = hull.getAttribute('position')
  // The bonnet slopes down, and the tail a little.
  for (let i = 0; i < at.count; i++) { const y = at.getY(i), z = at.getZ(i); if (y > 0.4) at.setY(i, 0.4 + (y - 0.4) * (1 - 0.55 * smooth(-0.2, -1.4, z) - 0.3 * smooth(0.6, 1.4, z))) }
  hull.computeVertexNormals()
  const parts = [tint(hull, hex)]
  const stripe = (z0: number, z1: number, y0: number, y1: number) => { const long = Math.hypot(z1 - z0, y1 - y0), g = new BoxGeometry(0.3, 0.03, long); g.rotateX(-Math.atan2(y1 - y0, z1 - z0)); g.translate(0, (y0 + y1) / 2, (z0 + z1) / 2); return tint(g, CREAM) }
  parts.push(stripe(-1.32, -0.4, 0.57, 0.775), stripe(0.5, 1.22, 0.785, 0.68))
  parts.push(tint(new SphereGeometry(0.4, 22, 12).scale(0.98, 0.42, 1.28).translate(0, 0.74, 0.1), BLACK))
  parts.push(tint(new SphereGeometry(0.235, 20, 14).translate(0, 0.98, 0.16), CREAM), tint(new SphereGeometry(0.236, 16, 8, 0, Math.PI, 1, 0.7).rotateY(Math.PI).translate(0, 0.97, 0.15), hex))
  for (const x of [-1, 1]) {
    parts.push(tint(new SphereGeometry(0.1, 12, 8).scale(1, 0.7, 1).translate(x * 0.34, 0.56, -1.22), '#fff2b8'))
    parts.push(tint(wheel.clone().scale(1.15, 1.12, 1.12).translate(x * 0.62, 0.34, 0.8), BLACK), tint(new CylinderGeometry(0.03, 0.03, 0.3, 6).rotateZ(Math.PI / 2).translate(x * 0.55, 0.36, -0.82), '#8d8a86'))
  }
  for (const g of parts) if (!g.getAttribute('normal')) g.computeVertexNormals()
  const all = mergeGeometries(parts)!
  for (const g of parts) g.dispose()
  return all
}

const enamel = new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.9 })
/** Cars drive through each other, so one has to be on top: yours is at the bottom. It only looks nearer to the camera, by a metre or so for each, and doesn't move. */
const coats = Array.from({ length: 5 }, (_, i) => Object.assign(enamel.clone(), { polygonOffset: true, polygonOffsetUnits: -4000 * i }))
const shade = new ShaderMaterial({
  vertexShader: `varying vec2 q; void main() { q = position.xy * 2.; vec4 w = modelMatrix * vec4(position, 1.); gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: `varying vec2 q; void main() { vec2 d = max(abs(q) - vec2(.3), 0.) / .7; gl_FragColor = vec4(vec3(1. - .5 * pow(max(0., 1. - length(d)), 1.6)), 1.); }`,
  transparent: true, depthWrite: false, blending: MultiplyBlending, premultipliedAlpha: true,
})
const FLOOR = new PlaneGeometry(1, 1)
function shadow(w: number, l: number) { const m = new Mesh(FLOOR, shade); m.scale.set(w, l, 1); m.rotation.x = -Math.PI / 2; m.position.y = 0.03; m.renderOrder = 2; return m }

export class CarView {
  readonly group = new Group()
  private under = shadow(2.5, 3.7)
  private lean = new Group()
  private front: Mesh[] = []
  private racer: Racer
  constructor(racer: Racer) {
    this.racer = racer
    const coat = coats[racer.id]!, main = new Mesh(body(PIGMENTS[racer.own]!.hex), coat)
    this.lean.add(main)
    for (const x of [-1, 1]) { const w = new Mesh(wheel, coat); w.position.set(x * 0.62, 0.33, -0.82); this.front.push(w); this.lean.add(w) }
    this.lean.scale.setScalar(CAR.length / 2.66)
    this.group.add(this.under, this.lean); this.group.rotation.order = 'YXZ'
    main.renderOrder = 3; for (const w of this.front) w.renderOrder = 3
  }
  /** `ahead` is how long it is since the last step, so that it moves smoothly at any frame rate (s). */
  update(ahead: number, dt: number) {
    const { car, controls } = this.racer
    this.group.position.set(car.x + Math.sin(car.course) * car.speed * ahead, 0, car.z - Math.cos(car.course) * car.speed * ahead); this.group.rotation.y = -car.yaw
    const ease = 1 - Math.exp(-10 * dt), roll = Math.max(-0.16, Math.min(0.16, Math.sin(car.slip) * 0.2 + controls.steer * 0.04 * car.speed / CAR.top))
    this.lean.rotation.z += (roll - this.lean.rotation.z) * ease; this.lean.rotation.x += ((car.braking ? -0.05 : car.kick > 0 ? 0.07 : 0) - this.lean.rotation.x) * ease
    for (const w of this.front) w.rotation.y += (-controls.steer * 0.42 + car.slip * 0.4 - w.rotation.y) * ease
    // The light always comes from the top left, whichever way the car points.
    this.under.position.x = 0.34 * Math.cos(car.yaw) + 0.5 * Math.sin(car.yaw); this.under.position.z = 0.5 * Math.cos(car.yaw) - 0.34 * Math.sin(car.yaw)
  }
  dispose() { this.group.removeFromParent(); (this.lean.children[0] as Mesh).geometry.dispose() }
}

const tin = tint(new LatheGeometry([[0, 0.12], [0.98, 0.12], [1.04, 0.4], [1.12, 0.46], [1.2, 0.4], [1.12, 0.0], [0, 0]].map(([x, y]) => new Vector2(x, y)), 40), '#fbf8f0'), top = new PlaneGeometry(2.1, 2.1).rotateX(-Math.PI / 2)
const tinned = new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.15, side: 2 })
const faces = new Map<string, MeshBasicMaterial>()
/** Wet paint in a pan, with its picture in it. */
function face(kind: PotKind, colour: number) {
  const key = kind === 'water' ? kind : `${kind}${colour}`
  let material = faces.get(key)
  if (!material) {
    const canvas = document.createElement('canvas'), x = canvas.getContext('2d')!, n = canvas.width = canvas.height = 256, hex = kind === 'water' ? '#a8d3df' : PIGMENTS[colour]!.hex
    const { d, line } = ICONS[kind], icon = new Path2D(d)
    x.fillStyle = hex; x.beginPath(); x.arc(n / 2, n / 2, n * 0.47, 0, 7); x.fill()
    const light = x.createRadialGradient(n * 0.36, n * 0.3, 4, n / 2, n / 2, n * 0.48); light.addColorStop(0, 'rgb(255 255 255 / .35)'); light.addColorStop(0.5, 'rgb(255 255 255 / 0)'); light.addColorStop(1, 'rgb(20 10 40 / .28)')
    x.fillStyle = light; x.fill()
    x.translate(n / 2, n / 2); x.scale(6.6, 6.6); x.translate(-12, -12)
    x.fillStyle = x.strokeStyle = kind === 'water' ? '#0f5f78' : '#fffaf0'; x.lineWidth = 2.8; x.lineCap = x.lineJoin = 'round'
    if (line) x.stroke(icon); else x.fill(icon)
    const map = new CanvasTexture(canvas); map.colorSpace = 'srgb'; map.anisotropy = 4
    faces.set(key, material = new MeshBasicMaterial({ map, transparent: true }))
  }
  return material
}
export class PotView {
  readonly group = new Group()
  private pot: Pot
  private face: Mesh
  private size = 1
  constructor(pot: Pot) {
    this.pot = pot; this.face = new Mesh(top, face(pot.kind, pot.colour)); this.face.position.y = 0.2; this.face.renderOrder = 3
    const pan = new Mesh(tin, tinned), under = shadow(3.4, 3.4); pan.renderOrder = 2; under.position.x = 0.25; under.position.z = 0.35
    this.group.add(under, pan, this.face); this.group.position.set(pot.x, 0, pot.z)
  }
  update(dt: number) {
    const { pot } = this
    this.size += ((pot.gone > 0 ? 0 : 1) - this.size) * (1 - Math.exp(-(pot.gone > 0 ? 18 : 7) * dt))
    this.group.visible = this.size > 0.03; this.group.scale.setScalar(this.size * 0.92)
    if (!pot.gone) this.face.material = face(pot.kind, pot.colour)
  }
}

const pencil = mergeGeometries([tint(new CylinderGeometry(0.72, 0.72, 1.5, 6).translate(0, 0.75, 0), '#ecb22c'), tint(new ConeGeometry(0.72, 1, 6).translate(0, 2, 0), '#f2dcb4'), tint(new ConeGeometry(0.26, 0.37, 6).translate(0, 2.33, 0), '#33302e')])!
/** Two pencils stood on their ends, with a line between them. */
export class GateView {
  readonly group = new Group()
  private line: Mesh<PlaneGeometry, MeshBasicMaterial>
  constructor(gate: { x: number; z: number; heading: number }) {
    for (const side of [-1, 1]) { const p = new Mesh(pencil, enamel), s = shadow(2.6, 2.6); p.position.x = side * GATE; p.renderOrder = 3; s.position.x = side * GATE + 0.4; s.position.z = 0.45; this.group.add(s, p) }
    this.line = new Mesh(FLOOR, new MeshBasicMaterial({ color: '#d6195a', transparent: true, depthWrite: false })); this.line.rotation.x = -Math.PI / 2; this.line.scale.set(GATE * 2 - 1.2, 0.3, 1); this.line.position.y = 0.04; this.line.renderOrder = 2
    this.group.add(this.line); this.group.position.set(gate.x, 0, gate.z); this.group.rotation.y = -gate.heading
  }
  update(next: boolean, time: number) { this.line.material.opacity = next ? 0.75 + 0.25 * Math.sin(time * 7) : 0.12; this.line.scale.y = next ? 0.5 : 0.2 }
}
/** Points the way to a gate that's out of sight. */
export function pointer() {
  const s = new Shape([new Vector2(0, 0.9), new Vector2(0.75, -0.5), new Vector2(0, -0.15), new Vector2(-0.75, -0.5)]), g = new ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false })
  const m = new Mesh(g.rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#d6195a' })); m.renderOrder = 3
  return m
}
