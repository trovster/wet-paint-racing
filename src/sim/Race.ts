import { CAR, Car } from './Car.ts'
import type { Controls } from './Car.ts'
import { Coverage } from './Coverage.ts'
import { Driver, HOUSE, RIVALS } from './Driver.ts'
import type { Style } from './Driver.ts'
import { clamp, mulberry32, wrap } from './Noise.ts'
import { HALF, SHEET } from './Path.ts'
import type { Path } from './Path.ts'
import { fieldOf, pathOf } from './Sheets.ts'
import type { Sheet } from './Sheets.ts'
import { PENCIL, PIGMENTS, Tank } from './Tank.ts'
import type { Colour } from './Tank.ts'

export type Mode = 'race' | 'turf' | 'doodle'
export type PotKind = 'refill' | 'second' | 'fat' | 'water' | 'splatter' | 'flick'
export const POTS: Record<PotKind, { name: string; does: string }> = {
  refill: { name: 'Refill', does: 'half a tank' },
  second: { name: 'Second Colour', does: 'one from each side, for a lap' },
  fat: { name: 'Fat Brush', does: 'double width' },
  water: { name: 'Water', does: 'makes paint run again' },
  splatter: { name: 'Splatter', does: 'drops a slippery blot' },
  flick: { name: 'Flick', does: 'a burst of speed' },
}
const KINDS = Object.keys(POTS) as PotKind[]

/** Something left on the paper. `wet` bleeds and dries, `dry` is a line, and `water` lifts what's already there. */
export type Layer = 'wet' | 'dry' | 'water'
export interface Strip { kind: 'strip'; layer: Layer; /** Both ends: the middle, the way across, and half the width. */ x0: number; z0: number; nx0: number; nz0: number; h0: number; x1: number; z1: number; nx1: number; nz1: number; h1: number; left: Colour; right: Colour; /** Whose it is. */ by: number }
export interface Blot { kind: 'blot'; layer: Layer; x: number; z: number; r: number; colour: Colour; by: number }
export type Mark = Strip | Blot

export interface Happening { type: 'count' | 'go' | 'lap' | 'finish' | 'pot' | 'use' | 'splash' | 'kick' | 'gate' | 'slip' | 'colour' | 'over'; racer: number; /** How hard, or which. */ n: number; kind?: PotKind }

export interface Pot { x: number; z: number; s: number; d: number; kind: PotKind; colour: Colour; /** Seconds until it's back. */ gone: number }
interface Edge { x: number; z: number; nx: number; nz: number; h: number }

export const LAPS = 3
export const TURF = 120 // seconds
const COUNT = 3
/** Room at the edge of the sheet (m). */
const MARGIN = 5
/** The corners you can drive into are round (m). In a square one, each side turns you into the other, and you're stuck. */
const ROUND = 9
/** From the middle of a gate to each of its posts (m). */
export const GATE = 5.5
const SPLASH = 5 // m/s
const WATER = 20 // metres that a puddle is carried
const POT_BACK = 7 // seconds
const STAMP = 0.42 // metres between marks

export class Racer {
  readonly car = new Car()
  readonly tank: Tank
  readonly id: number
  readonly style: Style
  /** Its own colour. Pots can change what's in the tank. */
  readonly own: Colour
  driver?: Driver
  /** Distance round the lap, and from the middle of the road (m, positive to the right). */
  s = 0
  d = 0
  /** Distance since the start line (m). */
  total = 0
  lap = 0
  /** When it crossed the line for the last time (s). */
  finished?: number
  /** A pot that's waiting to be used. */
  pocket?: PotKind
  pocketColour: Colour = 0
  fat = 0
  /** Metres of clean water left on the tyres. */
  water = 0
  /** The lap distance at which the second colour runs out. */
  secondEnds = 0
  nextGate = 1
  /** Distance slid, for the numbers at the end (m). */
  slid = 0
  controls: Controls = { steer: 0, throttle: 0, brake: 0, drift: false }
  /** Half the width of the wash now (m). */
  half = 0
  dab = 0
  spray = 0
  since = 0
  waits = 0
  brush?: Edge
  lines: (Edge | undefined)[] = []
  wetEdge?: Edge
  constructor(id: number, style: Style, own: Colour, driver?: Driver) { this.id = id; this.style = style; this.own = own; this.tank = new Tank(own); this.driver = driver }
}

export interface Options { seed?: number; laps?: number; /** Nobody at the wheel of the first car, so it drives itself. */ auto?: boolean }
export interface Result { place: number; shares: number[]; paint: number; stars: number; time?: number; order: number[]; slid: number }

/** One race, turf war or doodle. It has no pictures or sounds: it leaves `marks` and `events` for whoever draws and plays them. */
export class Race {
  readonly sheet: Sheet
  readonly mode: Mode
  readonly path: Path
  readonly racers: Racer[] = []
  readonly coverage: Coverage
  readonly pots: Pot[] = []
  readonly puddles: { x: number; z: number; r: number }[]
  readonly gates: { x: number; z: number; heading: number; s: number }[]
  readonly laps: number
  readonly marks: Mark[] = []
  readonly events: Happening[] = []
  /** Seconds since "go"; negative while it counts down. */
  time: number
  over = false
  private random: () => number
  private blots: { x: number; z: number; r: number; dries: number; by: number }[] = []
  private free: boolean

  constructor(sheet: Sheet, mode: Mode, { seed = 1, laps = LAPS, auto = false }: Options = {}) {
    this.sheet = sheet; this.mode = mode; this.laps = laps; this.path = pathOf(sheet); this.random = mulberry32(seed)
    this.time = mode === 'doodle' ? 0 : -COUNT
    /** Without barriers you can drive anywhere on the paper. */
    this.free = mode === 'doodle' || !!sheet.gates
    const { path, random } = this, field = fieldOf(sheet)
    this.racers.push(new Racer(0, HOUSE, 0, auto ? new Driver(HOUSE, random) : undefined))
    if (mode !== 'doodle') RIVALS.forEach((r, i) => this.racers.push(new Racer(i + 1, r, r.colour, new Driver(r, random))))
    this.racers[0]!.tank.endless = mode === 'doodle'
    // You start fourth: there's someone to catch, and someone behind.
    const grid = mode === 'doodle' ? [0] : [4, 1, 3, 0, 2]
    grid.forEach((id, i) => {
      const racer = this.racers[id]!, back = 3.4 + i * 3.6, f = path.at(-back), d = i % 2 ? 1.6 : -1.6
      racer.car.place(f.x + Math.cos(f.heading) * d, f.z + Math.sin(f.heading) * d, f.heading)
      racer.s = path.length - back; racer.d = d; racer.total = -back
    })
    this.coverage = new Coverage(this.racers.length, mode === 'doodle' ? (_, x, z) => x > MARGIN && z > MARGIN && x < SHEET.w - MARGIN && z < SHEET.h - MARGIN : i => field[i]! < (sheet.gates ? GATE : HALF))
    this.gates = sheet.gates ? sheet.points.map(([x, z]) => { const { s } = path.project(x, z), f = path.at(s); return { x: f.x, z: f.z, heading: f.heading, s } }).sort((a, b) => a.s - b.s) : []
    this.puddles = (sheet.puddles ?? []).map((at, i) => { const f = path.at(at * path.length), d = i % 2 ? 1 : -1; return { x: f.x + Math.cos(f.heading) * d, z: f.z + Math.sin(f.heading) * d, r: 2.5 } })
    this.setOut()
  }

  /** Rows of pots, spread round the lap. A doodle has all of them, all over the paper. */
  private setOut() {
    const { path, random } = this, add = (x: number, z: number, s: number, d: number, kind = this.pick()) => this.pots.push({ x, z, s, d, kind, colour: Math.floor(random() * PIGMENTS.length), gone: 0 })
    if (this.mode === 'doodle') {
      for (let k = 0, tries = 0; k < 18 && tries < 900; tries++) {
        const x = 12 + random() * (SHEET.w - 24), z = 12 + random() * (SHEET.h - 24), me = this.racers[0]!.car
        if (this.pots.some(p => Math.hypot(p.x - x, p.z - z) < 15) || Math.hypot(me.x - x, me.z - z) < 9) continue
        add(x, z, 0, 0, k < 6 ? 'refill' : KINDS[1 + k % 5]); this.pots.at(-1)!.colour = k % PIGMENTS.length; k++
      }
      return
    }
    const rows = Math.round(path.length / 55)
    for (let i = 0; i < rows; i++) {
      const s = (i + 0.62) / rows * path.length, f = path.at(s), across = i % 2 ? [-1.9, 1.9] : [-2.4, 0, 2.4], full = Math.floor(random() * across.length)
      // There's always a refill in a row, or a bad run of luck would leave you drawing in pencil.
      across.forEach((d, k) => add(f.x + Math.cos(f.heading) * d, f.z + Math.sin(f.heading) * d, s, d, k === full ? 'refill' : undefined))
    }
  }
  private pick(): PotKind { const r = this.random(); return r < 0.25 ? 'refill' : KINDS[1 + Math.floor((r - 0.25) / 0.75 * 5)]! }

  get you() { return this.racers[0]! }
  /** Racers from first to last. */
  get order() {
    const far = (r: Racer) => r.finished === undefined ? r.total : 1e6 - r.finished
    return [...this.racers].sort(this.mode === 'turf' ? (a, b) => this.coverage.share(b.id) - this.coverage.share(a.id) : (a, b) => far(b) - far(a)).map(r => r.id)
  }
  get place() { return this.order.indexOf(0) + 1 }

  /** Two results that pull against each other: where you came, and how much of the road is yours. The best of both is three stars. */
  result(): Result {
    const { order, you, racers } = this, shares = racers.map(r => this.coverage.share(r.id)), place = order.indexOf(0) + 1, paint = 1 + shares.filter(s => s > shares[0]!).length
    const stars = this.mode === 'doodle' ? 0 : this.mode === 'turf' ? Math.max(0, 4 - place) : place === 1 && paint === 1 ? 3 : place === 1 || paint === 1 ? 2 : place <= 3 || paint <= 3 ? 1 : 0
    return { place, shares, paint, stars, time: you.finished, order, slid: you.slid }
  }

  step(dt: number, controls: Controls) {
    const before = this.time
    this.time += dt
    if (before < 0) {
      if (Math.ceil(before) !== Math.ceil(this.time) || before === -COUNT) this.say(this.time < 0 ? 'count' : 'go', 0, before === -COUNT ? COUNT : 1 - Math.ceil(this.time))
      if (this.time < 0) return
    }
    for (const pot of this.pots) pot.gone = Math.max(0, pot.gone - dt)
    this.blots = this.blots.filter(b => b.dries > this.time)
    for (const racer of this.racers) this.move(racer, dt, controls)
    this.bump()
    if (this.over) return
    if (this.mode === 'turf' ? this.time >= TURF : this.mode === 'race' && this.you.finished !== undefined) { this.over = true; this.say('over', 0, 0) }
  }
  /** Drives somebody home when you've finished, or stops a doodle. */
  end() { if (!this.over) { this.over = true; this.say('over', 0, 0) } }
  private say(type: Happening['type'], racer: number, n: number, kind?: PotKind) { this.events.push({ type, racer, n, kind }) }

  private move(racer: Racer, dt: number, controls: Controls) {
    const { car, driver } = racer, { path } = this
    let pace = 1
    if (driver || racer.finished !== undefined) {
      const leader = this.you, gap = this.mode === 'race' && racer !== leader ? leader.total - racer.total : 0
      const driven = (driver ?? (racer.driver = new Driver(HOUSE, this.random))).drive(car, path, racer.s, dt, this.tempting(racer), 1 + 0.07 * clamp(gap / 45, -1, 1), this.mode === 'turf')
      racer.controls = driven; pace = driven.pace
      if (racer.pocket && (racer.waits -= dt) < 0) this.use(racer)
    } else racer.controls = controls
    const x = car.x, z = car.z
    if (car.step(dt, racer.controls, pace) && !racer.tank.empty) this.fling(racer, 10)
    if (car.kick > 0.7 && racer.spray <= 0) { racer.spray = 0.3; this.say('kick', racer.id, 1) }
    racer.spray = Math.max(0, racer.spray - dt); racer.fat = Math.max(0, racer.fat - dt)
    this.keepIn(racer)
    this.follow(racer)
    const moved = Math.hypot(car.x - x, car.z - z)
    for (const p of this.puddles) if (Math.hypot(car.x - p.x, car.z - p.z) < p.r) racer.water = WATER
    for (const b of this.blots) if (b.by !== racer.id && car.slippery <= 0 && Math.hypot(car.x - b.x, car.z - b.z) < b.r) { car.slippery = 0.8; this.say('slip', racer.id, 1) }
    if (racer.tank.second !== undefined && racer.total > racer.secondEnds) racer.tank.second = undefined
    for (const pot of this.pots) if (!pot.gone && Math.hypot(car.x - pot.x, car.z - pot.z) < 1.7) this.take(racer, pot)
    this.paint(racer, moved, dt)
  }

  /** Is there a pot ahead that's worth going out of the way for? */
  private tempting(racer: Racer) {
    if (this.sheet.gates) return
    let best: Pot | undefined, least = Infinity
    for (const pot of this.pots) {
      const ahead = (pot.s - racer.s + this.path.length) % this.path.length
      if (pot.gone > 0 || ahead > 26 || ahead < 2) continue
      const worth = Math.abs(pot.d - racer.d) - (pot.kind === 'refill' ? (1 - racer.tank.amount) * 5 : racer.pocket ? -3 : 1.4) + racer.id * 0.1
      if (worth < least) { least = worth; best = pot }
    }
    return least < 1.5 ? best!.d : undefined
  }

  private keepIn(racer: Racer) {
    const { car } = racer
    let hit = 0
    const wall = (heading: number, out: 1 | -1) => { hit = Math.max(hit, car.scrape(heading, out)) }
    if (this.free) {
      const room = MARGIN + ROUND, x = clamp(car.x, room, SHEET.w - room), z = clamp(car.z, room, SHEET.h - room), dx = car.x - x, dz = car.z - z, far = Math.hypot(dx, dz)
      if (far > ROUND) { car.x = x + dx / far * ROUND; car.z = z + dz / far * ROUND; wall(Math.atan2(dz, dx), 1) }
    } else {
      const { s, d } = this.path.project(car.x, car.z, racer.s), room = HALF - CAR.width * 0.55 - 0.35 * Math.abs(Math.sin(car.slip))
      if (Math.abs(d) > room) {
        const f = this.path.at(s), out = d > 0 ? 1 : -1, back = Math.abs(d) - room
        car.x -= Math.cos(f.heading) * back * out; car.z -= Math.sin(f.heading) * back * out
        wall(f.heading, out)
      }
    }
    if (hit > SPLASH) this.splash(racer, hit)
  }

  /** Keeps count of how far round everyone is. */
  private follow(racer: Racer) {
    const { path, gates } = this, { car } = racer, L = path.length, was = racer.s
    if (gates.length && this.mode !== 'doodle') {
      // Nothing holds you to the line between two gates, so only the gates count for certain.
      const next = gates[racer.nextGate % gates.length]!, laps = Math.floor(racer.nextGate / gates.length), last = racer.nextGate ? gates[(racer.nextGate - 1) % gates.length]!.s + Math.floor((racer.nextGate - 1) / gates.length) * L : 0
      const to = next.s + laps * L, way = Math.hypot(car.x - next.x, car.z - next.z)
      racer.total = Math.max(racer.total, clamp(to - way, last, to))
      racer.s = path.project(car.x, car.z, was, 14).s
      if (way < GATE) { racer.nextGate++; racer.total = Math.max(racer.total, to); this.say('gate', racer.id, racer.nextGate) }
      // Drivers follow the line itself, so if one is pushed off it, it looks further for the way back.
      if (racer.driver && path.distance(car.x, car.z) > 9) racer.s = path.project(car.x, car.z, to - way / 2, 40).s
    } else {
      const { s, d } = path.project(car.x, car.z, this.mode === 'doodle' ? undefined : was)
      racer.s = s; racer.d = d
      racer.total += wrap((s - was) / L * 2 * Math.PI) / (2 * Math.PI) * L
    }
    const lap = Math.floor(racer.total / L + 1e-9)
    if (lap <= racer.lap || this.mode === 'doodle') return
    racer.lap = lap
    if (this.mode === 'race' && lap >= this.laps && racer.finished === undefined) { racer.finished = this.time; this.say('finish', racer.id, lap) } else this.say('lap', racer.id, lap)
  }

  private take(racer: Racer, pot: Pot) {
    pot.gone = this.mode === 'doodle' ? 3 : POT_BACK
    // In a turf war, and for a rival, the paint is always its own colour. Otherwise nobody could tell whose is whose.
    const colour = racer.id || this.mode === 'turf' ? racer.own : pot.colour
    const was = racer.tank.colour
    if (pot.kind === 'refill') racer.tank.refill(colour)
    else { racer.pocket = pot.kind; racer.pocketColour = pot.colour; racer.waits = 0.6 + this.random() * 3 }
    this.say('pot', racer.id, pot.kind === 'refill' ? colour : pot.colour, pot.kind)
    if (racer.tank.colour !== was) this.say('colour', racer.id, colour)
    pot.kind = pot.kind === 'refill' ? 'refill' : this.pick(); pot.colour = Math.floor(this.random() * PIGMENTS.length)
  }
  /** Uses whatever is in the pocket. */
  use(racer: Racer) {
    const { pocket: kind, car } = racer
    if (!kind) return
    racer.pocket = undefined
    if (kind === 'second') { racer.tank.split(racer.pocketColour); racer.secondEnds = racer.total + this.path.length; this.say('colour', racer.id, racer.pocketColour) }
    if (kind === 'fat') racer.fat = 8
    if (kind === 'water') racer.water = 150
    if (kind === 'flick') { car.push(); racer.spray = 0; this.fling(racer, 26) }
    if (kind === 'splatter') {
      const r = 2.1, x = car.x - Math.sin(car.course) * 3.4, z = car.z + Math.cos(car.course) * 3.4
      this.blot(racer, x, z, r)
      this.blots.push({ x, z, r: r + 0.4, dries: this.time + 6, by: racer.id })
      this.drops(racer, x, z, 0, 22, 6.3, 6)
    }
    this.say('use', racer.id, racer.pocketColour, kind)
  }

  /** Cars push each other apart, and swap a splash. */
  private bump() {
    const near = CAR.width * 1.12
    for (let i = 0; i < this.racers.length; i++) for (let j = i + 1; j < this.racers.length; j++) {
      const p = this.racers[i]!, q = this.racers[j]!, a = p.car, b = q.car, dx = b.x - a.x, dz = b.z - a.z, gap = Math.hypot(dx, dz) || 0.01
      if (gap >= near) continue
      const nx = dx / gap, nz = dz / gap, push = (near - gap) / 2
      a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push
      const v = (c: Car) => [Math.sin(c.course) * c.speed, -Math.cos(c.course) * c.speed] as const, [ax, az] = v(a), [bx, bz] = v(b), closing = (ax - bx) * nx + (az - bz) * nz
      if (closing <= 0) continue
      const set = (c: Car, x: number, z: number) => { const way = c.speed < 0 ? -1 : 1, speed = Math.hypot(x, z); c.speed = way * speed; if (speed > 1) { const turn = clamp(wrap(Math.atan2(x * way, -z * way) - c.course), -0.3, 0.3); c.course = wrap(c.course + turn); c.yaw = wrap(c.yaw + turn * 0.6) } }
      set(a, ax - nx * closing * 0.75, az - nz * closing * 0.75); set(b, bx + nx * closing * 0.75, bz + nz * closing * 0.75)
      if (closing > SPLASH * 0.7) { this.splash(p, closing); this.splash(q, closing) }
    }
  }

  // Paint ---------------------------------------------------------------------------------------------------------------------------

  private blot(racer: Racer, x: number, z: number, r: number, colour = racer.tank.left) {
    if (colour === PENCIL) return
    this.marks.push({ kind: 'blot', layer: 'wet', x, z, r, colour, by: racer.id })
    if (r > 0.3) this.coverage.paint(racer.id, colour, x, z, x, z, r * 0.9)
  }
  /** Drops thrown out from a spot, most of them small and close. */
  private drops(racer: Racer, x: number, z: number, way: number, count: number, spread: number, far: number) {
    const { random } = this
    for (let i = 0; i < count; i++) {
      const a = way + (random() - 0.5) * spread, d = 0.7 + far * random() ** 1.5
      this.blot(racer, x + Math.sin(a) * d, z - Math.cos(a) * d, (0.07 + 0.3 * random() ** 2.4) * (1 - 0.4 * d / (far + 1)), random() < 0.5 ? racer.tank.left : racer.tank.right)
    }
  }
  private splash(racer: Racer, hit: number) {
    if (racer.spray > 0) return
    racer.spray = 0.35
    const { car } = racer, hard = clamp(hit / 16)
    this.blot(racer, car.x + Math.sin(car.yaw) * 0.9, car.z - Math.cos(car.yaw) * 0.9, 0.5 + 0.7 * hard)
    this.drops(racer, car.x, car.z, car.yaw, 8 + Math.round(10 * hard), 3.4, 3 + 5 * hard)
    this.say('splash', racer.id, hard)
  }
  /** A fan of drops behind the car. */
  private fling(racer: Racer, count: number) { racer.dab = Math.max(racer.dab, 0.3); this.drops(racer, racer.car.x, racer.car.z, racer.car.course + Math.PI, count, 1.5, 7) }

  /** What the tyres leave behind this time. */
  private paint(racer: Racer, moved: number, dt: number) {
    const { car, tank } = racer, back = CAR.length * 0.34, sin = Math.sin(car.yaw), cos = Math.cos(car.yaw), nx = Math.cos(car.course), nz = Math.sin(car.course)
    const wide = racer.fat > 0 ? 1.7 : 1
    if (car.braking && car.speed > 9 && !car.drifting && racer.dab <= 0 && racer.half < 0.05) racer.dab = 0.16
    racer.dab = Math.max(0, racer.dab - dt)
    const slip = Math.abs(Math.sin(car.slip)), want = tank.empty ? 0 : car.drifting ? Math.min(1.6, 0.75 + 1.2 * slip) * wide : car.kick > 0.4 ? 1.1 * wide : racer.dab > 0 ? 0.5 * wide : 0
    racer.half += (want - racer.half) * (1 - Math.exp(-(want > racer.half ? 13 : 16) * dt))
    if (want === 0 && racer.half < 0.09) racer.half = 0
    if (car.drifting) racer.slid += moved
    tank.use(moved, racer.half * 2)
    racer.water = Math.max(0, racer.water - moved)
    if ((racer.since += moved) < STAMP) return
    racer.since = 0
    const from = (e: Edge | undefined, to: Edge, layer: Layer, left: Colour, right: Colour) => {
      if (e && Math.hypot(to.x - e.x, to.z - e.z) < 3) this.marks.push({ kind: 'strip', layer, x0: e.x, z0: e.z, nx0: e.nx, nz0: e.nz, h0: e.h, x1: to.x, z1: to.z, nx1: to.nx, nz1: to.nz, h1: to.h, left, right, by: racer.id })
      return to
    }
    const x = car.x - sin * back * 0.6, z = car.z + cos * back * 0.6
    if (racer.water > 0) racer.wetEdge = from(racer.wetEdge, { x, z, nx, nz, h: 0.95 }, 'water', 0, 0)
    else racer.wetEdge = undefined
    if (racer.half) {
      const was = racer.brush
      racer.brush = from(was, { x, z, nx, nz, h: racer.half }, 'wet', tank.left, tank.right)
      if (was && racer.half > 0.3) this.coverage.paint(racer.id, tank.left, was.x, was.z, x, z, racer.half)
    } else racer.brush = undefined
    // Hair lines from all four tyres: the front ones only while they aren't following the back ones.
    for (let i = 0; i < 4; i++) {
      const side = i % 2 ? 1 : -1, along = i < 2 ? -back : back
      if (i > 1 && Math.abs(car.slip) < 0.12) { racer.lines[i] = undefined; continue }
      const e = { x: car.x + sin * along + cos * side * CAR.width * 0.42, z: car.z - cos * along + sin * side * CAR.width * 0.42, nx, nz, h: 0.032 }, colour = side < 0 ? tank.left : tank.right
      racer.lines[i] = from(racer.lines[i], e, 'dry', colour, colour)
    }
  }
}
