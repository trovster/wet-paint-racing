import { AddEquation, BufferAttribute, BufferGeometry, ClampToEdgeWrapping, CustomBlending, DataTexture, DoubleSide, DynamicDrawUsage, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, MaxEquation, Mesh, NoBlending, OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera, PlaneGeometry, RepeatWrapping, RGBAFormat, Scene, ShaderMaterial, SrcAlphaFactor, TextureLoader, UnsignedByteType, WebGLRenderTarget, ZeroFactor } from 'three'
import type { Texture, WebGLRenderer } from 'three'
import { mulberry32 } from '../sim/Noise.ts'
import { SHEET } from '../sim/Path.ts'
import type { Mark } from '../sim/Race.ts'
import { PIGMENTS } from '../sim/Tank.ts'
import { bake } from './Print.ts'

/** Paint is kept as how much light it soaks up, per channel. Adding two amounts multiplies the colours, as real layers do. 1 in a texture is this much. */
export const THICK = 3.2
/** Channels of a hex colour, from 0 to 1. */
export const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]
/** What a colour soaks up, at full strength on white paper. */
export const soak = (hex: string) => rgb(hex).map(c => Math.min(1, -Math.log(Math.max(c, 0.03)) / THICK)) as [number, number, number]
const INKS = [...PIGMENTS.map(p => soak(p.hex)), soak('#7d776c')] // the last is pencil

/** Squares of the sheet, 8 m each, that are worked on only while they're wet. */
const COLS = 16, ROWS = 12, SQUARE = SHEET.w / COLS
/** Seconds that a wash takes to dry. */
const DRY = 3.4
/** Steps a second, and what each one takes away is worked out for this many. */
const RATE = 30
/** The most marks that can be made in one go. Any more wait for the next. */
const MOST = 2400
/** How much of what's below a new wash hides. Less would be truer, and turn to mud by the third lap. */
export const HIDE = 0.74

/** Random greys that repeat without a seam, at four sizes in four channels. Every shader here uses it for paper and edges. */
export function noiseTexture() {
  const n = 512, data = new Uint8Array(n * n * 4), random = mulberry32(11), smooth = (t: number) => t * t * (3 - 2 * t)
  for (let c = 0; c < 4; c++) {
    const sum = new Float32Array(n * n)
    // Fine paper grain, then three rougher and rougher textures.
    for (const [cells, level] of ([[[256, 0.55], [128, 0.3], [64, 0.15]], [[64, 0.5], [128, 0.3], [256, 0.2]], [[16, 0.55], [32, 0.28], [64, 0.17]], [[6, 0.55], [12, 0.28], [24, 0.17]]] as const)[c]!) {
      const grid = Float32Array.from({ length: cells * cells }, random), k = cells / n
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const u = x * k, v = y * k, i = Math.floor(u), j = Math.floor(v), s = smooth(u - i), t = smooth(v - j), I = (i + 1) % cells, J = (j + 1) % cells
        const a = grid[j * cells + i]!, b = grid[j * cells + I]!, d = grid[J * cells + i]!, e = grid[J * cells + I]!
        sum[y * n + x]! += level * (a + (b - a) * s + (d - a) * t + (a - b - d + e) * s * t)
      }
    }
    for (let i = 0; i < n * n; i++) data[i * 4 + c] = Math.max(0, Math.min(255, (0.5 + (sum[i]! - 0.5) * 1.9) * 255))
  }
  const texture = new DataTexture(data, n, n, RGBAFormat, UnsignedByteType)
  texture.wrapS = texture.wrapT = RepeatWrapping; texture.magFilter = LinearFilter; texture.minFilter = LinearMipmapLinearFilter; texture.generateMipmaps = true; texture.anisotropy = 4; texture.needsUpdate = true
  return texture
}

const TO_CLIP = `vec4 clip(vec2 p) { return vec4(p / vec2(${SHEET.w}., ${SHEET.h}.) * 2. - 1., 0., 1.); }`
/** One mark. `at` runs across it: 1 is the edge, whatever its size. */
const MARK_VERTEX = `
attribute vec2 at; attribute float half_; attribute vec3 inkA; attribute vec3 inkB; attribute float line; attribute float hand;
varying vec2 vAt; varying vec2 vPlace; varying float vHalf; varying vec3 vA; varying vec3 vB; varying float vLine; varying float vHand;
${TO_CLIP}
void main() { vAt = at; vPlace = position.xy; vHalf = half_; vA = inkA; vB = inkB; vLine = line; vHand = hand; gl_Position = clip(position.xy); }`
const MARK_FRAGMENT = `
uniform sampler2D noise; uniform sampler2D under; uniform float lift;
varying vec2 vAt; varying vec2 vPlace; varying float vHalf; varying vec3 vA; varying vec3 vB; varying float vLine; varying float vHand;
/** Everyone's brush is different, so that colour isn't the only way to tell whose paint is whose: yours is plain, then fine streaks, spots, broad bands and rings. */
float brush(vec4 rough, vec4 broad) {
  float across = vAt.y * vHalf;
  if (vHand < .5) return 0.;
  if (vHand < 1.5) return .3 * sin(across * 26. + rough.b * 3.);
  if (vHand < 2.5) return -.5 * smoothstep(.62, .74, texture2D(noise, vPlace / 13.).b);
  if (vHand < 3.5) return .3 * sin(across * 7.5 + broad.b * 2.);
  return .32 * sin(texture2D(noise, vPlace / 17.).a * 34.);
}
void main() {
  vec4 rough = texture2D(noise, vPlace / 9.), fine = texture2D(noise, vPlace / 2.3 + .37), broad = texture2D(noise, vPlace / 41.);
  // How far in from the edge this is (m). The noise pushes the edge in and out.
  float wob = min(vHalf * .55, .3), in_ = (1. - length(vAt)) * vHalf + ((texture2D(noise, vPlace / 17.).a - .5) * 1.3 + (rough.b - .5) * 1.1 + (rough.g - .5) * .3) * wob;
  if (vLine > .5) { float a = smoothstep(-.02, .03, (1. - length(vAt)) * vHalf) * (.5 + .7 * fine.r); gl_FragColor = vec4(vA * a, a * .3); return; }
  float a = smoothstep(-.03, .05, in_);
  if (a <= .001) discard;
  if (lift > 0.) { vec4 was = texture2D(under, vPlace / vec2(${SHEET.w}., ${SHEET.h}.)); gl_FragColor = vec4(was.rgb * a * lift, a); return; }
  // Pigment pools at the rim, runs thin in places, and cracks where one puddle met another.
  float rim = (1. - smoothstep(.0, .2, in_)) * .62, flow = .62 + (broad.b - .5) * .55 + (rough.b - .5) * .4 + brush(rough, broad);
  float vein = smoothstep(.035, .0, abs(broad.g - .5)) * .22 * smoothstep(.1, .5, in_);
  vec3 ink = mix(vA, vB, smoothstep(-.12, .12, vAt.y + (rough.g - .5) * .5));
  gl_FragColor = vec4(ink * clamp(flow + rim + vein, .2, 1.5), a);
}`

const TILE_VERTEX = `attribute vec2 square; varying vec2 vUv; void main() { vUv = (square + uv) / vec2(${COLS}., ${ROWS}.); gl_Position = vec4(vUv * 2. - 1., 0., 1.); }`
/** How much of what's wet goes into the paper in this step. */
const SETTLE = `uniform float dry; float settle(float water) { return water <= .012 ? 1. : water < .3 ? .09 * dry : 0.; }`
const SETTLE_FRAGMENT = `uniform sampler2D wet; varying vec2 vUv; ${SETTLE}
void main() { vec4 w = texture2D(wet, vUv); float f = settle(w.a); if (f <= 0.) discard; float there = clamp(max(w.r, max(w.g, w.b)) * 2.4, 0., 1.); gl_FragColor = vec4(w.rgb * f, there * ${HIDE} * f); }`
/** Water creeps into dry paper along the grain, and pigment only moves where there's water on both sides. */
const RUN_FRAGMENT = `uniform sampler2D wet; uniform sampler2D noise; uniform vec2 texel; varying vec2 vUv; ${SETTLE}
void main() {
  vec4 c = texture2D(wet, vUv), n[4];
  n[0] = texture2D(wet, vUv + vec2(texel.x, 0.)); n[1] = texture2D(wet, vUv - vec2(texel.x, 0.)); n[2] = texture2D(wet, vUv + vec2(0., texel.y)); n[3] = texture2D(wet, vUv - vec2(0., texel.y));
  vec2 place = vUv * vec2(${SHEET.w}., ${SHEET.h}.); float grain = texture2D(noise, place / 5.).g, open = smoothstep(.3, .8, grain);
  vec3 run = vec3(0.); float creep = 0.;
  for (int i = 0; i < 4; i++) { run += (n[i].rgb - c.rgb) * min(n[i].a, c.a); creep += n[i].a - c.a; }
  float water = c.a + creep * (.015 + .075 * open) - dry * (.8 + .5 * grain) / ${(DRY * RATE).toFixed(1)};
  gl_FragColor = vec4(c.rgb * (1. - settle(c.a)) + run * (.05 + .16 * open), max(water, 0.));
}`

/** To keep a painting, both layers go into one ordinary picture, as square roots: that leaves more steps for thin washes. */
const PAGE_VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }'
const KEEP_FRAGMENT = `uniform sampler2D wet; uniform sampler2D dry; varying vec2 vUv;
void main() { vec4 w = texture2D(wet, vUv); float there = clamp(max(w.r, max(w.g, w.b)) * 2.4, 0., 1.); gl_FragColor = vec4(sqrt(clamp(texture2D(dry, vUv).rgb * (1. - ${HIDE} * there) + w.rgb, 0., 1.)), 1.); }`
const BACK_FRAGMENT = 'uniform sampler2D kept; varying vec2 vUv; void main() { vec3 c = texture2D(kept, vUv).rgb; gl_FragColor = vec4(c * c, 1.); }'

/** The paint on the sheet. Wet paint bleeds for a few seconds and then goes into the dry layer for good. */
export class Paint {
  /** Dry paint: what each spot soaks up. */
  readonly dry: WebGLRenderTarget
  readonly noise: DataTexture
  private wets: WebGLRenderTarget[]
  private gl: WebGLRenderer
  private camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  /** When each square will be dry. */
  private until = new Float64Array(COLS * ROWS)
  private now = 0
  private owed = 0
  /** 1, or more to dry faster. */
  haste = 1
  /** Steps a second. */
  rate = RATE
  private queue: Mark[] = []
  private geometry = new BufferGeometry()
  private data: Record<'position' | 'at' | 'half_' | 'inkA' | 'inkB' | 'line' | 'hand', BufferAttribute>
  private squares = new InstancedBufferGeometry()
  private square = new InstancedBufferAttribute(new Float32Array(COLS * ROWS * 2), 2)
  private scene = new Scene()
  private mesh: Mesh<BufferGeometry, ShaderMaterial>
  private wash: ShaderMaterial
  private line: ShaderMaterial
  private lift: ShaderMaterial
  private wipe: ShaderMaterial
  private settle: ShaderMaterial
  private run: ShaderMaterial

  /** `width` is the dry layer's, in pixels. The wet one is half that: water has no fine detail. */
  constructor(gl: WebGLRenderer, width: number) {
    this.gl = gl
    const half = gl.extensions.has('EXT_color_buffer_float') || gl.extensions.has('EXT_color_buffer_half_float')
    const target = (w: number) => new WebGLRenderTarget(w, w * SHEET.h / SHEET.w, { type: half ? HalfFloatType : UnsignedByteType, format: RGBAFormat, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping })
    this.dry = target(width); this.wets = [target(width / 2), target(width / 2)]
    this.noise = noiseTexture()

    const sizes = { position: 3, at: 2, half_: 1, inkA: 3, inkB: 3, line: 1, hand: 1 }, make = (n: number) => new BufferAttribute(new Float32Array(MOST * 4 * n), n).setUsage(DynamicDrawUsage)
    this.data = Object.fromEntries(Object.entries(sizes).map(([k, n]) => [k, make(n)])) as typeof this.data
    for (const [k, a] of Object.entries(this.data)) this.geometry.setAttribute(k, a)
    this.geometry.setIndex(Array.from({ length: MOST }, (_, i) => [0, 1, 2, 2, 1, 3].map(k => i * 4 + k)).flat())
    this.squares.setAttribute('position', new BufferAttribute(new Float32Array(12), 3)); this.squares.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2))
    this.squares.setIndex([0, 1, 2, 2, 1, 3]); this.squares.setAttribute('square', this.square.setUsage(DynamicDrawUsage))

    const base = { depthTest: false, depthWrite: false, transparent: true, side: DoubleSide }, noise = { value: this.noise as Texture }, dry = { value: 1 }, wet = { value: null as Texture | null }
    const mark = (options: object, lift = 0, under: Texture | null = null) => new ShaderMaterial({ ...base, vertexShader: MARK_VERTEX, fragmentShader: MARK_FRAGMENT, uniforms: { noise, lift: { value: lift }, under: { value: under } }, blending: CustomBlending, ...options })
    // Fresh paint takes the place of what's still wet, so that going over a spot twice doesn't make it darker.
    this.wash = mark({ blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendEquation: AddEquation, blendEquationAlpha: MaxEquation, blendSrcAlpha: OneFactor, blendDstAlpha: OneFactor })
    this.line = mark({ blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor })
    // Clean water lifts most of what's dry, and then that's taken off the paper.
    this.lift = mark({ blendSrc: OneFactor, blendDst: OneFactor, blendEquationAlpha: MaxEquation, blendSrcAlpha: OneFactor, blendDstAlpha: OneFactor }, 0.7, this.dry.texture)
    this.wipe = mark({ blendSrc: ZeroFactor, blendDst: OneMinusSrcAlphaFactor })
    this.wipe.fragmentShader = MARK_FRAGMENT.replace('gl_FragColor = vec4(ink * clamp(flow + rim + vein, .2, 1.5), a)', 'gl_FragColor = vec4(0., 0., 0., a * .7)')
    this.settle = new ShaderMaterial({ ...base, vertexShader: TILE_VERTEX, fragmentShader: SETTLE_FRAGMENT, uniforms: { wet, dry }, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor })
    this.run = new ShaderMaterial({ ...base, vertexShader: TILE_VERTEX, fragmentShader: RUN_FRAGMENT, uniforms: { wet, dry, noise, texel: { value: [2 / width, 2 / width * SHEET.w / SHEET.h] } }, blending: NoBlending })
    this.mesh = new Mesh(this.geometry, this.wash); this.mesh.frustumCulled = false; this.scene.add(this.mesh)
    this.clear()
  }
  /** Wet paint: what it soaks up, and how much water there is. */
  get wet() { return this.wets[0]! }

  clear() {
    const { gl } = this, was = gl.getRenderTarget(), alpha = gl.getClearAlpha()
    gl.setClearAlpha(0)
    for (const t of [this.dry, ...this.wets]) { gl.setRenderTarget(t); gl.clear(true, false, false) }
    gl.setClearAlpha(alpha); gl.setRenderTarget(was)
    this.queue.length = 0; this.until.fill(0)
  }
  add(marks: readonly Mark[]) { this.queue.push(...marks) }

  private draw(target: WebGLRenderTarget, geometry: BufferGeometry, material: ShaderMaterial) {
    const { gl } = this, was = gl.autoClear
    gl.autoClear = false; this.mesh.geometry = geometry; this.mesh.material = material
    gl.setRenderTarget(target); gl.render(this.scene, this.camera); gl.setRenderTarget(null); gl.autoClear = was
  }

  private quad(i: number, corners: readonly (readonly [x: number, z: number, across: number, along: number, half: number])[], a: number, b: number, by: number, line: boolean) {
    const { position, at, half_, inkA, inkB, line: lines, hand } = this.data, A = INKS[a]!, B = INKS[b]!
    corners.forEach(([x, z, across, along, half], k) => { const v = i * 4 + k; position.setXYZ(v, x, z, 0); at.setXY(v, along, across); half_.setX(v, half); inkA.setXYZ(v, ...A); inkB.setXYZ(v, ...B); lines.setX(v, line ? 1 : 0); hand.setX(v, by) })
  }
  private stamp(marks: readonly Mark[], ...passes: [WebGLRenderTarget, ShaderMaterial][]) {
    if (!marks.length) return
    marks.forEach((m, i) => {
      if (m.kind === 'blot') {
        const e = m.r + 0.4, k = e / m.r
        this.quad(i, [[m.x - e, m.z - e, -k, -k, m.r], [m.x + e, m.z - e, -k, k, m.r], [m.x - e, m.z + e, k, -k, m.r], [m.x + e, m.z + e, k, k, m.r]], m.colour, m.colour, m.by, false)
        return this.touch(m.x - e, m.z - e, m.x + e, m.z + e)
      }
      const line = m.layer === 'dry', pad = line ? 0.05 : 0.4, corner = (x: number, z: number, nx: number, nz: number, h: number, side: number) => [x + nx * (h + pad) * side, z + nz * (h + pad) * side, side * (h + pad) / h, 0, h] as const
      this.quad(i, [corner(m.x0, m.z0, m.nx0, m.nz0, m.h0, -1), corner(m.x0, m.z0, m.nx0, m.nz0, m.h0, 1), corner(m.x1, m.z1, m.nx1, m.nz1, m.h1, -1), corner(m.x1, m.z1, m.nx1, m.nz1, m.h1, 1)], m.left, m.right, m.by, line)
      if (!line) { const e = Math.max(m.h0, m.h1) + 0.5; this.touch(Math.min(m.x0, m.x1) - e, Math.min(m.z0, m.z1) - e, Math.max(m.x0, m.x1) + e, Math.max(m.z0, m.z1) + e) }
    })
    for (const a of Object.values(this.data)) { a.clearUpdateRanges(); a.addUpdateRange(0, marks.length * 4 * a.itemSize); a.needsUpdate = true }
    this.geometry.setDrawRange(0, marks.length * 6)
    for (const [target, material] of passes) this.draw(target, this.geometry, material)
  }
  /** These squares are wet, for now. */
  private touch(x0: number, z0: number, x1: number, z1: number) {
    for (let j = Math.max(0, Math.floor(z0 / SQUARE)); j <= Math.min(ROWS - 1, z1 / SQUARE); j++) for (let i = Math.max(0, Math.floor(x0 / SQUARE)); i <= Math.min(COLS - 1, x1 / SQUARE); i++) this.until[j * COLS + i] = this.now + DRY * 1.6
  }
  /** Whether anything is still wet. */
  get running() { return this.until.some(t => t > this.now) }

  update(dt: number) {
    if (this.queue.length) {
      const now = this.queue.splice(0, MOST), of = (layer: string) => now.filter(m => m.layer === layer)
      this.stamp(of('water'), [this.wet, this.lift], [this.dry, this.wipe]); this.stamp(of('wet'), [this.wet, this.wash]); this.stamp(of('dry'), [this.dry, this.line])
    }
    this.owed = Math.min(this.owed + dt * this.rate, 3)
    for (; this.owed >= 1; this.owed--) this.step()
  }
  private step() {
    const pace = this.haste * RATE / this.rate, long = pace / RATE
    this.now += long
    let n = 0
    // Two steps more than it needs, so that both copies end up dry.
    this.until.forEach((t, i) => { if (t > this.now - 3 * long) this.square.setXY(n++, i % COLS, Math.floor(i / COLS)) })
    if (!n) return
    this.square.needsUpdate = true; this.squares.instanceCount = n
    this.settle.uniforms.wet!.value = this.wet.texture; this.settle.uniforms.dry!.value = pace
    this.draw(this.dry, this.squares, this.settle); this.draw(this.wets[1]!, this.squares, this.run)
    this.wets.reverse()
  }

  /** Draws over a whole layer. */
  private page(target: WebGLRenderTarget, fragmentShader: string, textures: Record<string, Texture>) {
    const page = new PlaneGeometry(2, 2), material = new ShaderMaterial({ vertexShader: PAGE_VERTEX, fragmentShader, uniforms: Object.fromEntries(Object.entries(textures).map(([k, value]) => [k, { value }])), depthTest: false, depthWrite: false, blending: NoBlending })
    this.draw(target, page, material); page.dispose(); material.dispose()
  }
  /** Everything that's been painted so far, as a JPEG that `restore` can put back. It's read straight away, so what happens next doesn't matter. */
  save() {
    const { width, height } = this.dry, target = new WebGLRenderTarget(width, height, { depthBuffer: false }), pixels = new Uint8ClampedArray(width * height * 4)
    this.page(target, KEEP_FRAGMENT, { wet: this.wet.texture, dry: this.dry.texture })
    this.gl.readRenderTargetPixels(target, 0, 0, width, height, pixels); target.dispose()
    // ponytail: each time a painting is gone on with, it's a JPEG of a JPEG. Keep a PNG if that ever shows.
    return bake(pixels, width, height, 0.95)
  }
  /** Gets a picture from `save` ready. */
  async open(picture: Blob) {
    const url = URL.createObjectURL(picture)
    try { const t = await new TextureLoader().loadAsync(url); t.flipY = false; t.generateMipmaps = false; t.minFilter = LinearFilter; return t } finally { URL.revokeObjectURL(url) }
  }
  /** Puts it on a bare sheet, dry. */
  restore(kept: Texture) { this.clear(); this.page(this.dry, BACK_FRAGMENT, { kept }); kept.dispose() }
  dispose() { for (const t of [this.dry, ...this.wets, this.noise, this.geometry, this.squares, this.wash, this.line, this.lift, this.wipe, this.settle, this.run]) t.dispose() }
}
