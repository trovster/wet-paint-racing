import { PMREMGenerator, Vector3, WebGLRenderer } from 'three'
import type { Texture } from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { Haptics } from '../Haptics.ts'
import { POTS } from '../sim/Race.ts'
import type { Happening, Mode, Options, Result } from '../sim/Race.ts'
import { SHEETS, sheetOf } from '../sim/Sheets.ts'
import type { SheetId } from '../sim/Sheets.ts'
import { PIGMENTS } from '../sim/Tank.ts'
import { $, UI, clock, day, ordinal } from '../ui/UI.ts'
import type { State } from '../ui/UI.ts'
import { Board, STEP } from './Board.ts'
import { Overhead } from './Camera.ts'
import { Input } from './Input.ts'
import { Paint } from './Paint.ts'
import { print, share, stamp } from './Print.ts'
import { Sound } from './Sound.ts'
import { change, keep, layerOf, loadBest, loadLast, loadMuted, loadRaces, paintings, saveBest, saveLast, saveMuted, saveRaces } from './Storage.ts'
import type { Layer, Painting } from './Storage.ts'

/** Milliseconds on, off, on… */
const FEEL = { drift: [14, 46], pot: [30], kick: [40, 30, 60], end: [60, 60, 60, 60, 140] }
/** Seconds from the end of the race until the cars leave, and until the results come in. */
const LEAVE = 1.1, SHOW = 3.9
/** How long the race behind the title goes on before it starts again (s). */
const SHOWING = 75

export interface Start { sheet?: SheetId; mode?: Mode; /** Drives by itself. */ bot?: boolean; laps?: number; seed?: number; /** Goes straight to the finished picture. */ print?: boolean; touch?: boolean; stats?: boolean }

/** A painting to go on with: `id` is its number in the portfolio, if it's in there. */
interface Going { sheet: SheetId; name: string; id: number | null; layer: Layer }
const title = (p: Painting) => p.name || sheetOf(p.sheet)?.name || 'Painting'
const when = (date: number, time?: number) => day(date) + (time === undefined ? '' : ` · ${clock(time, true)}`)

export class Game {
  private gl: WebGLRenderer
  private light: Texture
  private paint: Paint
  private board!: Board
  private view = new Overhead()
  private ui: UI
  private input = new Input()
  private haptics = new Haptics($('steer'), $('drift'), $('brake'))
  private sound?: Sound
  private muted = loadMuted()
  private state: State = 'title'
  private start: Start
  private mode: Mode
  private sheet: SheetId
  /** Seconds since the race ended. */
  private after = 0
  private result?: Result
  /** The picture in the portfolio that this painting is. */
  private kept?: Promise<number | null>
  /** The paint of the painting that's just been finished. */
  private layer?: Promise<Layer>
  /** What you've called this painting, if you have. */
  private called = ''
  private going?: Going
  private finished = { date: 0, time: undefined as number | undefined }
  private slidYet = 0
  private last = 0
  private frame = 0
  private hudDue = 0
  private slow = { time: 0, frames: 0 }
  private ratio = 1
  private pen?: { x: number; z: number }
  private controller = new AbortController()
  private still = matchMedia('(prefers-reduced-motion: reduce)')
  private stats?: HTMLElement

  constructor(root: HTMLElement, start: Start) {
    this.start = start; this.ui = new UI(root)
    const canvas = $<HTMLCanvasElement>('view'), touch = !!start.touch || matchMedia('(pointer: coarse)').matches, { signal } = this.controller
    const gl = this.gl = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.ratio = Math.min(devicePixelRatio, 2); gl.setPixelRatio(this.ratio); gl.setClearColor('#3a2c22')
    const pmrem = new PMREMGenerator(gl), room = new RoomEnvironment(); this.light = pmrem.fromScene(room, 0.03).texture; pmrem.dispose(); room.dispose()
    // Two layers with a copy each: about 200 MB of paint at the full size, and 90 MB on a phone.
    this.paint = new Paint(gl, Math.min(touch ? 3072 : 4096, gl.capabilities.maxTextureSize))
    const last = loadLast(); this.mode = start.mode ?? (['race', 'turf', 'doodle'] as const).find(m => m === last.mode) ?? 'race'; this.sheet = start.sheet ?? sheetOf(last.sheet)?.id ?? 'first-wash'

    this.touching(touch)
    addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !this.ui.root.classList.contains('touching')) this.touching(true) }, { signal, capture: true })
    // iPhones only count a touch as a press once it ends.
    for (const type of ['mousedown', 'touchend', 'keydown']) addEventListener(type, () => this.wake(), { signal, capture: true })
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.pause(); this.haptics.stop() } this.sound?.setActive(!document.hidden && this.state !== 'paused') }, { signal })
    for (const type of ['gesturestart', 'gesturechange']) document.addEventListener(type, e => e.preventDefault(), { signal, passive: false })
    // Without the paint there's nothing to come back to.
    canvas.addEventListener('webglcontextlost', e => e.preventDefault(), { signal }); canvas.addEventListener('webglcontextrestored', () => location.reload(), { signal })
    new ResizeObserver(() => this.resize()).observe(canvas); this.resize()

    this.input.bindSteer($('steer')); this.input.bind($('drift'), 'drift'); this.input.bind($('brake'), 'brake')
    $('pot').addEventListener('pointerdown', e => { e.preventDefault(); this.input.tap('use') })
    const press = (id: string, act: () => void) => { const b = $(id); this.haptics.button(b); b.addEventListener('click', () => { this.sound?.tap(); act() }, { signal }) }
    press('start', () => this.play()); press('resume', () => this.resume()); press('restart', () => this.going ? void this.goOn(this.going) : this.play()); press('leave', () => this.title()); press('done', () => { this.board.race.end(); this.resume() })
    press('again', () => this.play()); press('home', () => this.title()); press('next', () => { this.sheet = SHEETS[(SHEETS.findIndex(s => s.id === this.sheet) + 1) % SHEETS.length]!.id; this.play() })
    press('open-share', () => void this.offer()); press('share-back', () => this.show('results')); press('more', () => void this.more()); press('open-sign', () => this.show('sign')); press('signed', () => { this.show('results'); this.keepIt() })
    press('open-folio', () => void this.folio()); press('folio-back', () => this.show('title')); press('pause', () => this.pause()); press('mute', () => this.mute())
    $('choose').addEventListener('change', () => { this.sound?.tap(); const { mode, sheet } = this.ui.choice, other = sheet !== this.sheet; this.mode = mode; this.sheet = sheet; this.choose(); if (other) this.backdrop() }, { signal })
    canvas.addEventListener('pointerdown', e => { if (this.state === 'sign') { (document.activeElement as HTMLElement | null)?.blur(); canvas.setPointerCapture(e.pointerId); const { x, z } = this.pen = this.spot(e); this.stroke({ x: x - 0.1, z }, { x: x + 0.1, z }, 0.2) } }, { signal })
    canvas.addEventListener('pointermove', e => this.write(e), { signal })
    for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => { this.pen = undefined }, { signal })
    const name = $<HTMLInputElement>('name')
    name.addEventListener('input', () => { this.called = name.value.trim(); this.caption() }, { signal })
    $('mute').setAttribute('aria-pressed', String(this.muted))
    if (start.stats) root.append(this.stats = Object.assign(document.createElement('div'), { className: 'stats' }))

    if (start.sheet || start.mode || start.print) this.play(); else this.title()
    if (start.print) this.rush()
    this.last = performance.now(); this.frame = requestAnimationFrame(this.loop)
  }

  private touching(on: boolean) { if (this.ui.root.classList.toggle('touching', on)) this.resize(); this.input.auto = on }
  /** Sound can only start from a press, and a phone call stops it until the next one. */
  private wake() { try { this.sound ??= new Sound(this.muted) } catch { /* no sound here */ } if (this.state !== 'paused') this.sound?.setActive(true) }
  private mute() { this.muted = !this.muted; saveMuted(this.muted); this.sound?.setMuted(this.muted); $('mute').setAttribute('aria-pressed', String(this.muted)) }
  private show(state: State) { const was = this.state; this.state = state; this.ui.show(state); this.input.active = state === 'playing'; this.input.clear(); if (was === 'playing') { this.sound?.update(); this.haptics.stop() } }

  private resize() {
    const canvas = this.gl.domElement, w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    this.gl.setPixelRatio(this.ratio); this.gl.setSize(w, h, false); this.view.resize(w, h); const touching = this.ui.root.classList.contains('touching'); this.view.thumbs = touching && h > w ? 0.22 : 0; this.view.low = touching && h <= w ? 130 / h : 0
    if (this.board) this.render(0)
  }
  /** A fresh sheet of paper. */
  private lay(mode: Mode, options: Options) {
    const old = this.board as Board | undefined
    this.board = new Board(this.paint, this.light, sheetOf(this.sheet)!, mode, options); old?.dispose()
  }

  // Before the race ---------------------------------------------------------------------------------------------------------------------

  private title() { this.show('title'); this.sound?.setActive(true); this.choose(); this.backdrop(); void document.fonts.load('20px "Caveat Brush"') }
  private choose() { this.ui.root.dataset.mode = this.mode; this.ui.choose(this.mode, this.sheet, id => loadBest(this.mode, id)); saveLast(this.mode, this.sheet) }
  /** Somebody else's race, behind the title. */
  private backdrop() {
    this.lay('race', { auto: true, laps: 99, seed: Date.now() })
    for (let t = 0; t < 14; t += STEP * 8) this.board.update(STEP * 8)
  }
  private play() {
    this.ui.root.dataset.mode = this.mode; saveLast(this.mode, this.sheet)
    this.lay(this.mode, { auto: this.start.bot, laps: this.start.laps, seed: this.start.seed ?? Date.now() })
    this.after = 0; this.result = undefined; this.kept = this.layer = this.going = undefined; this.name(''); this.slidYet = 0
    this.show('playing'); this.sound?.setActive(true); this.ui.hud(this.board.race)
    if (this.mode === 'doodle') this.ui.toast('Doodle', SHEETS.find(s => s.id === this.sheet)!.name)
    if (this.mode === 'doodle') this.ui.hint('Paint what you like, then pause to finish'); else if (loadRaces() < 3) this.ui.hint(this.ui.root.classList.contains('touching') ? 'Hold ← or → to steer. Hold Drift to paint, but it slows you down.' : '↑ to go, ← → to steer. Hold Space to drift and paint, but it slows you down.'); else this.ui.hint('')
  }
  private name(to: string) { this.called = to; $<HTMLInputElement>('name').value = to }
  /** Back to a painting, with no rivals and no clock, whatever it was before. */
  private async goOn(going: Going) {
    const was = this.state, paint = await this.paint.open(new Blob([going.layer.paint], { type: 'image/jpeg' }))
    if (this.state !== was) return paint.dispose()
    this.mode = 'doodle'; this.sheet = going.sheet; this.play()
    this.paint.restore(paint); this.board.race.coverage.restore(going.layer.colours)
    this.going = going; this.kept = Promise.resolve(going.id); this.name(going.name)
    this.ui.toast(going.name || sheetOf(going.sheet)!.name, 'Carry on where you left off')
  }
  private async more() { const layer = await this.layer, id = await this.kept ?? null; if (layer && this.state === 'results') await this.goOn({ sheet: this.board.race.sheet.id, name: this.called, id, layer }) }
  /** Runs the whole race at once. */
  private rush() {
    const { race } = this.board
    for (let t = 0; t < 300 && !race.over; t += 0.1) this.board.update(0.1)
    if (this.mode === 'doodle') race.end()
  }
  private pause() { if (this.state !== 'playing') return; this.show('paused'); this.sound?.setActive(false) }
  private resume() { this.show('playing'); this.sound?.setActive(true) }

  // After it ----------------------------------------------------------------------------------------------------------------------------

  private end() {
    const { race } = this.board, r = this.result = race.result(), time = race.mode === 'race' ? r.time ?? race.time : undefined
    this.show('ending'); this.after = 0; this.finished = { date: Date.now(), time }
    this.ui.toast(race.mode === 'doodle' ? 'Done!' : race.mode === 'turf' ? 'Time!' : ordinal(r.place), race.mode === 'race' ? 'Finished' : '', 1.6)
    this.sound?.end(r.stars); this.haptics.play(FEEL.end)
    // A race that drives itself doesn't count.
    const record = !this.start.bot && race.mode !== 'doodle' && saveBest(race.mode, race.sheet.id, { stars: r.stars, paint: r.shares[0]!, time })
    if (!this.start.bot) saveRaces(loadRaces() + 1)
    this.ui.results(race, r, record)
  }
  private leave() {
    this.board.leave(); void document.fonts.load('66px "Caveat Brush"').finally(() => this.caption())
  }
  private get heading() { return this.called || this.board.race.sheet.name }
  private caption() { this.board.paper.write(this.heading, when(this.finished.date, this.finished.time)) }
  private picture(crop: 'whole' | 'square' | 'tall' = 'whole', long?: number) { return print(this.gl, this.board.scene, this.board.race.coverage.owner, crop, long) }
  /** Puts the painting in the portfolio, or changes the one that's there. */
  private keepIt() {
    const { race, paper } = this.board, { date, time } = this.finished, stars = this.result?.stars ?? 0, was = this.kept, name = this.called
    // Both are read off the sheet before anything else can happen to it.
    paper.caption.visible = false; const drawn = this.picture('whole', 1400); paper.caption.visible = true
    const layer = this.layer = this.paint.save().then(async paint => ({ paint: await paint.arrayBuffer(), colours: race.coverage.colours })); layer.catch(() => { /* seen below */ })
    this.kept = (async () => {
      try {
        const painting = { sheet: race.sheet.id, mode: race.mode, date, time, stars, name, bare: true, picture: await drawn }, id = await was
        if (id && await change(id, painting, await layer)) return id
        const now = await keep(painting, await layer)
        this.ui.kept(now === null ? 'Every painting in your portfolio is pinned, so this one isn’t kept.' : ''); return now
      } catch { this.ui.kept('This browser can’t keep paintings, so share it if you like it.'); return null }
    })()
  }
  private async offer() {
    // The pictures are made before you choose one, because a share sheet only opens straight after a press.
    const [whole, square, tall] = await Promise.all([this.picture('whole'), this.picture('square'), this.picture('tall')])
    if (this.state !== 'results') return
    this.ui.crops([{ name: 'Whole', about: 'edges and all', picture: whole }, { name: 'Square', about: 'the best of it', picture: square }, { name: 'Tall', about: 'for a phone’s wallpaper', picture: tall }], picture => { this.sound?.tap(); void share(picture, `Wet Paint Racing - ${this.heading}`) })
    this.show('share')
  }
  private async folio() {
    let all: Awaited<ReturnType<typeof paintings>> = []
    try { all = await paintings() } catch { /* nothing can be kept here */ }
    if (this.state !== 'title') return
    const send = async (p: Painting) => share(p.bare ? await stamp(p.picture, title(p), when(p.date, p.time), !!sheetOf(p.sheet)?.dark) : p.picture, `Wet Paint Racing - ${title(p)}`)
    this.ui.paintings(all, {
      pin: p => { this.sound?.tap(); void change(p.id, { pinned: p.pinned }) }, share: p => { this.sound?.tap(); void send(p) }, name: p => void change(p.id, { name: p.name }),
      more: async p => { this.sound?.tap(); const layer = await layerOf(p.id); if (layer) await this.goOn({ sheet: p.sheet, name: p.name ?? '', id: p.id, layer }) },
    })
    this.show('folio')
  }

  /** Where on the sheet a finger is. */
  private spot(e: PointerEvent) {
    const r = this.gl.domElement.getBoundingClientRect(), { camera } = this.view, p = new Vector3((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2, 0.5).unproject(camera).sub(camera.position)
    return { x: camera.position.x - p.x / p.y * camera.position.y, z: camera.position.z - p.z / p.y * camera.position.y }
  }
  private write(e: PointerEvent) {
    if (!this.pen || this.state !== 'sign') return
    for (const each of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
      const from = this.pen, to = this.spot(each), dx = to.x - from.x, dz = to.z - from.z, l = Math.hypot(dx, dz)
      if (l < 0.12) continue
      // Quick strokes are thinner, as they are with a brush.
      this.stroke(from, to, 0.34 - Math.min(0.16, l * 0.05)); this.pen = to
    }
  }
  /** A short straight line of ink, `half` a width to each side (m), and a little past both ends so that the next one joins on. */
  private stroke(from: { x: number; z: number }, to: { x: number; z: number }, half: number) {
    const dx = to.x - from.x, dz = to.z - from.z, l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l, over = 0.12 / l, colour = this.board.race.sheet.dark ? 2 : 5
    this.paint.add([{ kind: 'strip', layer: 'wet', x0: from.x - dx * over, z0: from.z - dz * over, nx0: nx, nz0: nz, h0: half, x1: to.x + dx * over, z1: to.z + dz * over, nx1: nx, nz1: nz, h1: half, left: colour, right: colour, by: 0 }])
  }

  // Every frame -------------------------------------------------------------------------------------------------------------------------

  private loop = (now: number) => {
    this.frame = requestAnimationFrame(this.loop)
    const real = (now - this.last) / 1000, dt = Math.min(0.1, Math.max(0, real)); this.last = now
    if (this.input.took('mute')) this.mute()
    if (this.input.took('pause')) { if (this.state === 'playing') this.pause(); else if (this.state === 'paused') this.resume(); else if (this.state === 'folio') this.show('title'); else if (this.state === 'share' || this.state === 'sign') this.show('results') }
    if (this.state !== 'folio') this.render(dt)
    this.ui.root.classList.add('ready')
    if (this.state === 'playing' && real < 0.25) this.keepUp(real)
  }

  private render(dt: number) {
    const { board, state } = this, { race } = board, { you } = race
    if (state === 'playing') {
      if (this.input.took('use')) race.use(you)
      board.update(dt, step => this.input.controls(step))
    } else if (state === 'title') { board.update(dt); if (race.time > SHOWING) this.backdrop() }
    else if (state === 'ending') {
      const was = this.after; this.after += dt; board.update(dt)
      const leave = race.mode === 'doodle' ? 0.2 : LEAVE
      if (was < leave && this.after >= leave) this.leave()
      if (this.after >= SHOW || this.start.print && this.after > leave + 1.2) { this.show('results'); this.keepIt() }
    } else if (state !== 'paused') board.update(dt)
    for (const e of race.events.splice(0)) if (state === 'playing') this.happened(e)
    if (this.state === 'playing') this.drive(dt)
    if (state !== 'paused' || !dt) board.draw(dt, this.view.camera)
    const whole = state !== 'playing' && state !== 'paused' && !(state === 'ending' && this.after < LEAVE), { right, bottom } = this.ui.cover()
    // It waits until you're moving, or the view would slip back as you set off.
    this.view.follow(dt, you.car, race.mode !== 'doodle' && race.time < 2, whole, right, bottom, this.still.matches || !dt)
    this.gl.render(board.scene, this.view.camera)
    // Your name, for as long as there's a ring round your car. It's off to the side of the road, away from the others.
    const { style } = $('you'), go = board.paper.go.value; style.opacity = String(go)
    if (go) { const { x, z, yaw } = you.car, c = Math.cos(yaw), s = Math.sin(yaw), beside = Math.abs(c) > Math.abs(s), nx = beside ? Math.sign(c) : 0, nz = beside ? 0 : Math.sign(s), at = new Vector3(x + nx * 2.4, 0, z + nz * 2.4).project(this.view.camera); style.left = `${(at.x + 1) * 50}%`; style.top = `${(1 - at.y) * 50}%`; style.translate = `${(nx - 1) * 50}% ${(nz - 1) * 50}%` }
  }

  /** The numbers, the sounds and the feel of driving. */
  private drive(dt: number) {
    const { race } = this.board, { you } = race, { car, tank } = you, sliding = car.drifting && !tank.empty
    if ((this.hudDue -= dt) <= 0) { this.hudDue = 0.12; this.ui.hud(race) }
    if (sliding && race.time > 0 && (this.slidYet += dt) > 1.5) this.ui.hint('')
    const under = race.coverage.colourAt(car.x, car.z), on = race.time >= 0
    this.sound?.update(on ? { speed: Math.abs(car.speed), slide: car.drifting ? Math.max(car.slide, 0.5) : 0, wet: under !== undefined, dark: !!race.sheet.dark, colours: tank.empty ? [] : [tank.left, tank.right, ...under === undefined ? [] : [under]] } : undefined)
    this.haptics.loop(sliding ? FEEL.drift : undefined)
    if (this.stats) this.stats.textContent = `${car.speed.toFixed(1)} m/s  slide ${car.slide.toFixed(2)}  slip ${car.slip.toFixed(2)}  held ${car.held.toFixed(1)}\n${this.gl.info.render.calls} calls  ×${this.ratio.toFixed(2)}`
  }
  private happened({ type, racer, n, kind }: Happening) {
    const { race } = this.board, you = race.you, me = !racer, { sound, ui } = this, other = race.racers[racer]!.car, near = me ? 1 : Math.max(0, 1 - Math.hypot(other.x - you.car.x, other.z - you.car.z) / 30)
    if (type === 'over') return this.end()
    if (type === 'splash' && near > 0.05) { sound?.slap(n, near * (me ? 1 : 0.5)); if (me) this.haptics.play([30 + 90 * n]) }
    if (type === 'count') { ui.toast(String(n), '', 0.8); sound?.count(false) }
    if (type === 'go') { ui.toast('Go!', '', 0.8); sound?.count(true) }
    if (!me) return
    if (type === 'lap' && race.mode === 'race') { ui.toast(n === race.laps - 1 ? 'Last lap' : `Lap ${n + 1}`); sound?.lap() }
    if (type === 'pot' && kind) { sound?.plop(n); this.haptics.play(FEEL.pot); if (kind !== 'refill' && loadRaces() < 6) ui.toast(POTS[kind].name, POTS[kind].does, 1.3) }
    if (type === 'colour') { const now = [...new Set([you.tank.colour, you.tank.second ?? you.tank.colour])]; ui.toast('Colour changed!', now.map(c => PIGMENTS[c]!.name).join(' and '), 1.4, now) }
    if (type === 'use') { sound?.use(n); this.haptics.play(FEEL.kick) }
    if (type === 'kick') { sound?.kick(); this.haptics.play(FEEL.kick) }
    if (type === 'gate') sound?.count(true)
    if (type === 'slip') sound?.slap(0.3)
  }

  /** Fewer pixels, and then slower bleeding, for a device that can't manage 45 frames a second. */
  private keepUp(real: number) {
    const s = this.slow; s.time += real
    if (++s.frames < 100) return
    if (s.time / s.frames > 1 / 45) { if (this.ratio > 1) { this.ratio = Math.max(1, this.ratio * 0.8); this.resize() } else this.paint.rate = 15 }
    s.time = s.frames = 0
  }
  dispose() { cancelAnimationFrame(this.frame); this.controller.abort(); this.input.dispose(); this.sound?.dispose(); this.board.dispose(); this.paint.dispose(); this.gl.dispose() }
}
