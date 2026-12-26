import { CanvasTexture, DataTexture, DataUtils, HalfFloatType, LinearFilter, Mesh, MultiplyBlending, PlaneGeometry, RedFormat, ShaderMaterial, UnsignedByteType, Vector3 } from 'three'
import type { Texture } from 'three'
import { Coverage } from '../sim/Coverage.ts'
import type { Race } from '../sim/Race.ts'
import { HALF, SHEET } from '../sim/Path.ts'
import { fieldOf } from '../sim/Sheets.ts'
import { PIGMENTS } from '../sim/Tank.ts'
import { LAY, paper, uniform } from './Look.ts'
import { WORDS, pencil } from './Print.ts'
import { soak } from './Paint.ts'
import type { Paint } from './Paint.ts'

const FLAT = `varying vec2 p; void main() { vec4 w = modelMatrix * vec4(position, 1.); p = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }`
const GROUND = `
varying vec2 p;
uniform sampler2D road; uniform vec3 sheet; uniform vec3 tint; uniform float plain; uniform vec4 start; uniform vec4 way; uniform vec3 pen; uniform vec2 you; uniform vec3 mine; uniform float go; uniform vec3 puddles[4]; uniform vec3 eye;
${LAY}
vec3 desk(vec2 p) {
  vec4 a = texture2D(noise, vec2(p.x / 90., p.y / 6.)), b = texture2D(noise, vec2(p.x / 34., p.y / 2.2));
  return vec3(.36, .275, .21) * (.72 + .5 * a.b + .28 * (b.b - .5)) * (1. - .16 * smoothstep(.04, .0, abs(fract(p.y / 26. + .03 * a.a) - .5)));
}
float box(vec2 p) { vec2 q = abs(p - SHEET * .5) - SHEET * .5; return length(max(q, 0.)) + min(max(q.x, q.y), 0.); }
float away(vec2 p) { return texture2D(road, p / SHEET).r - ${HALF.toFixed(2)}; }
/** Where a spot is from a point on the road: across it, and along it. */
vec2 from(vec4 f, vec2 p) { p -= f.xy; return vec2(dot(p, vec2(f.w, f.z)), dot(p, vec2(f.z, -f.w))); }
/** How much ink there is this far inside a stroke. It gathers at the edge. */
float inked(float in_, float blot) { return smoothstep(-.02, .06, in_) * (.75 + (1. - smoothstep(0., .2, in_)) * .3 + (blot - .5) * .3); }
float stroke(vec2 p, vec2 a, vec2 b) { p -= a; b -= a; return length(p - b * clamp(dot(p, b) / dot(b, b), 0., 1.)); }
void main() {
  vec4 rough = texture2D(noise, p / 9.), fine = texture2D(noise, p / 2.3 + .37), broad = texture2D(noise, p / 47.);
  float edge = box(p) + (rough.b - .5) * .55 + (rough.g - .5) * .16 + (fine.g - .5) * .08;
  if (edge > 0.) {
    float shade = 1. - .62 * exp(-max(box(p - vec2(1.1, 1.6)), 0.) * .5);
    gl_FragColor = vec4(desk(p) * shade, 1.); return;
  }
  float d = away(p) + (rough.b - .5) * .1 + (fine.g - .5) * .03, onRoad = plain > .5 ? 1. : smoothstep(.05, -.05, d);
  // Bare paper round the outside, and a loose wash inside that.
  float in_ = min(min(p.x, SHEET.x - p.x) - 3.4, min(p.y - 3.4, SHEET.y - p.y - 5.4)) + ragged(p) * 1.2;
  float body = smoothstep(-.04, .08, in_), thin = .92 + (texture2D(noise, p / 90.).a - .5) * .34 + (broad.b - .5) * .14 + (rough.b - .5) * .07 + (1. - smoothstep(0., .3, in_)) * .4 + smoothstep(.02, .0, abs(broad.a - .5)) * .1;
  vec3 col = dark > .5 ? mix(sheet, exp(-tint * 3.2) * (.86 + .3 * thin), body * (1. - onRoad)) : sheet * exp(-tint * 3.2 * thin * body * (1. - onRoad));
  // The road is cut out of paper and laid on top, so it has a shadow and a pencil line.
  if (plain < .5) {
    col *= 1. - .3 * smoothstep(1.1, -.2, away(p - vec2(.42, .62))) * (1. - onRoad);
    float line = smoothstep(.07, .02, abs(d - .36 + (fine.b - .5) * .12)) + .8 * smoothstep(.06, .02, abs(d + .3 + (fine.g - .5) * .14));
    col = dark > .5 ? mix(col, vec3(.95), line * .4) : mix(col, vec3(.3, .28, .26), line * .3 * (.5 + fine.r));
  }
  // The start line.
  vec2 q = from(start, p);
  if (abs(q.y) < .9 && abs(q.x) < ${(HALF - 0.1).toFixed(2)}) { float c = mod(floor(q.x / .6) + floor(q.y / .6 + .5), 2.); col = mix(col, dark > .5 ? vec3(.92) : vec3(.27, .25, .24), c * (.62 + .3 * fine.r) * smoothstep(.9, .86, abs(q.y))); }
  float grain = tooth(p); vec4 ink = paintAt(p);
  // Which way to set off, and a ring round your car, in ink that lifts once the race starts.
  if (go > 0.) {
    vec2 a = from(way, p), tip = vec2(0., 2.5);
    float wob = (rough.b - .5) * .3 + (fine.g - .5) * .1, arrow = .42 - min(stroke(a, vec2(0., -2.3), tip), min(stroke(a, vec2(-1.8, .6), tip), stroke(a, vec2(1.8, .6), tip)));
    ink.rgb += (pen * inked(arrow + wob, rough.a) + mine * inked(.2 - abs(length(p - you) - 2.) + wob * .7, rough.a)) * go;
  }
  col = lay(col, ink.rgb * (1. + grain * .55));
  float water = ink.a;
  for (int i = 0; i < 4; i++) { float r = puddles[i].z - length(p - puddles[i].xy) + (rough.b - .5) * 1.4 + (rough.g - .5) * .6; if (puddles[i].z > 0.) { float a = smoothstep(-.03, .06, r); col *= 1. - a * vec3(.17, .08, .04) - a * (1. - smoothstep(0., .22, r)) * .13; water = max(water, a * .9); } }
  // Wet paint catches the light.
  vec2 look = (p - eye.xz) * .012; float shine = smoothstep(.5, .95, texture2D(noise, p / 19. + look).a * .7 + texture2D(noise, p / 13. - look).b * .3) * smoothstep(.15, .8, water);
  col += (vec3(1.) - col) * shine * .34;
  col *= 1. + grain * (dark > .5 ? .2 : .1);
  vec2 v = p / SHEET - .5; col *= 1. - dot(v, v) * .16;
  gl_FragColor = vec4(col, 1.);
}`

/** The sheet of paper on the desk: the printed road, the washes round it, and everything that's been painted since. */
export class Paper {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>
  /** How much paint there is near each spot, from 0 to 1. The scenery takes up colour with it. */
  readonly bloom: DataTexture
  /** The name, the date and your time, along the bottom of the sheet. */
  readonly caption: Mesh<PlaneGeometry, ShaderMaterial>
  /** How much there is of the arrow after the start line, and of the ring round your car, from 0 to 1. */
  readonly go = uniform(0)
  private canvas = document.createElement('canvas')
  private words: CanvasTexture
  private road: DataTexture
  private seen = new Float32Array(BW * BH)
  private paint: Paint

  constructor(race: Race, paint: Paint) {
    const { sheet, path } = race, start = path.at(0), way = path.at(4.6), field = fieldOf(sheet)
    this.paint = paint
    this.road = new DataTexture(Uint16Array.from(field, DataUtils.toHalfFloat), Coverage.cols, Coverage.rows, RedFormat, HalfFloatType)
    this.road.magFilter = this.road.minFilter = LinearFilter; this.road.needsUpdate = true
    this.bloom = new DataTexture(new Uint8Array(BW * BH), BW, BH, RedFormat, UnsignedByteType); this.bloom.magFilter = this.bloom.minFilter = LinearFilter; this.bloom.unpackAlignment = 1; this.bloom.needsUpdate = true
    const dark = uniform(sheet.dark ? 1 : 0)
    this.mesh = new Mesh(new PlaneGeometry(1600, 1200), new ShaderMaterial({
      vertexShader: FLAT, fragmentShader: GROUND,
      uniforms: {
        dark, noise: uniform(paint.noise), dry: uniform(paint.dry.texture), wet: uniform(paint.wet.texture), road: uniform(this.road), sheet: paper(!!sheet.dark), tint: uniform(soak(sheet.wash)),
        plain: uniform(sheet.gates ? 1 : 0), start: uniform([start.x, start.z, Math.sin(start.heading), Math.cos(start.heading)]), way: uniform([way.x, way.z, Math.sin(way.heading), Math.cos(way.heading)]), pen: uniform(soak(PIGMENTS[sheet.dark ? 2 : 5].hex)), you: uniform([race.you.car.x, race.you.car.z]), mine: uniform(soak(PIGMENTS[race.you.own]!.hex)), go: this.go, eye: uniform(new Vector3()),
        puddles: uniform(Array.from({ length: 4 }, (_, i) => { const p = race.puddles[i]; return new Vector3(p?.x ?? 0, p?.z ?? 0, p?.r ?? 0) })),
      },
    }))
    this.mesh.rotation.x = -Math.PI / 2; this.mesh.position.set(SHEET.w / 2, 0, SHEET.h / 2)

    pencil(this.canvas, '', '')
    this.words = new CanvasTexture(this.canvas); this.words.minFilter = LinearFilter; this.words.generateMipmaps = false
    this.caption = new Mesh(new PlaneGeometry(WORDS.w, WORDS.h), new ShaderMaterial({ vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, fragmentShader: `uniform sampler2D words; uniform float dark; varying vec2 vUv; void main() { float a = texture2D(words, vUv).a * .8; gl_FragColor = vec4(mix(vec3(1.), vec3(.36, .34, .33), a), 1.); if (dark > .5) gl_FragColor = vec4(vec3(.85), a); }`, uniforms: { words: uniform(this.words as Texture), dark }, transparent: true, depthWrite: false, ...(sheet.dark ? {} : { blending: MultiplyBlending, premultipliedAlpha: true }) }))
    this.caption.rotation.x = -Math.PI / 2; this.caption.position.set(SHEET.w / 2, 0.01, SHEET.h - WORDS.up); this.caption.visible = false
  }

  write(left: string, right: string) { pencil(this.canvas, left, right); this.words.needsUpdate = true; this.caption.visible = true }

  /** Lets colour spread into the scenery, and `least` everywhere. Every so often is enough. */
  spread(coverage: Coverage, least = 0) {
    const now = new Float32Array(BW * BH), { cols } = Coverage, k = cols / BW
    for (let i = 0; i < coverage.owner.length; i++) if (coverage.owner[i]) now[Math.floor(Math.floor(i / cols) / k) * BW + Math.floor(i % cols / k)]! += 1 / (k * k)
    const soft = blur(blur(blur(now, 3), 3), 3), data = this.bloom.image.data as Uint8Array
    for (let i = 0; i < soft.length; i++) { this.seen[i]! += (Math.min(1, Math.max(least, soft[i]! * 5)) - this.seen[i]!) * 0.2; data[i] = this.seen[i]! * 255 }
    this.bloom.needsUpdate = true
  }
  update(eye: Vector3) { this.mesh.material.uniforms.wet!.value = this.paint.wet.texture; (this.mesh.material.uniforms.eye!.value as Vector3).copy(eye) }
  dispose() { for (const m of [this.mesh, this.caption]) { m.geometry.dispose(); m.material.dispose(); m.removeFromParent() } this.road.dispose(); this.bloom.dispose(); this.words.dispose() }
}
/** Squares in `bloom`, 2 m each. */
const BW = SHEET.w / 2, BH = SHEET.h / 2
function blur(from: Float32Array, r: number) {
  const to = new Float32Array(from.length)
  for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) {
    let sum = 0
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) sum += from[Math.max(0, Math.min(BH - 1, y + j)) * BW + Math.max(0, Math.min(BW - 1, x + i))]!
    to[y * BW + x] = sum / (2 * r + 1) ** 2
  }
  return to
}
