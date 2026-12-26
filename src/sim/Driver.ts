import { SLIDE, cornerSpeed } from './Car.ts'
import type { Car, Controls } from './Car.ts'
import { clamp, lerp, wrap } from './Noise.ts'
import { HALF } from './Path.ts'
import type { Path } from './Path.ts'

/** A way of driving. */
export interface Style {
  name: string
  /** Share of the top speed. */
  pace: number
  /** How often it slides round a bend instead of driving it, 0 to 1. */
  wild: number
  /** How far outside the best line it goes round bends (m). */
  wide: number
  /** How much it wanders about (m). */
  wander: number
}
/** Named after brushes, and they paint like them: Rigger is neat and thin, Mop slides everywhere, Fan always goes wide, and Sable is smooth and quick. */
export const RIVALS: readonly (Style & { colour: number })[] = [
  { name: 'Rigger', colour: 5, pace: 0.945, wild: 0.3, wide: 0, wander: 0.2 },
  { name: 'Mop', colour: 3, pace: 0.965, wild: 1, wide: 0.6, wander: 1 },
  { name: 'Fan', colour: 1, pace: 0.955, wild: 0.75, wide: 3, wander: 0.5 },
  { name: 'Sable', colour: 4, pace: 0.97, wild: 0.55, wide: 0.3, wander: 0.3 },
]
/** Drives for you behind the title, and when testing. */
export const HOUSE: Style = { name: 'You', pace: 0.975, wild: 0.8, wide: 0.4, wander: 0.4 }

/** Drives a car round, looking only at the road ahead. */
export class Driver {
  readonly style: Style
  private random: () => number
  private bold = false
  private bend = 0
  /** Where in the road to slide this time (m from the middle). */
  private lane = 0
  private time = 0
  constructor(style: Style, random: () => number) { this.style = style; this.random = random; this.time = random() * 20 }

  /**
   * `aim` is somewhere worth going, as an offset from the centre line. `keen` goes faster or slower to keep a race close, and
   * `greedy` is after paint, not places. */
  drive(car: Car, path: Path, s: number, dt: number, aim?: number, keen = 1, greedy = false): Controls & { pace: number } {
    const { style } = this, half = HALF - 1.3
    this.time += dt
    // The best line goes from the outside of a bend to the inside, and out again.
    const near = path.at(s + 5 + car.speed * 0.22), sharp = Math.abs(near.curve), side = Math.sign(near.curve), after = path.at(s + 24)
    let line = side * half * clamp(sharp * 16) - Math.sign(after.curve) * half * 0.7 * clamp(Math.abs(after.curve) * 14) * clamp(1 - sharp * 20)
    line += -side * style.wide * clamp(sharp * 14) + Math.sin(this.time * 0.7) * style.wander
    if (this.bend && this.bold) line = lerp(line, this.lane, greedy ? 1 : 0.75)
    if (aim !== undefined) line = aim
    line = clamp(line, -half, half)
    const eye = path.at(s + 5.5 + car.speed * 0.36), x = eye.x + Math.cos(eye.heading) * line, z = eye.z + Math.sin(eye.heading) * line
    const want = Math.atan2(x - car.x, car.z - z), off = wrap(want - car.course)
    // Slow down in time for what's coming.
    let limit = Infinity
    for (let d = 2; d < 42; d += 4) {
      const v = cornerSpeed(path.at(s + d).curve) * (0.96 + 0.06 * style.pace)
      limit = Math.min(limit, Math.sqrt(v * v + 2 * 17 * Math.max(0, d - 3)))
    }
    // One choice for each bend, which holds until the road is straight again, or goes the other way.
    const bend = sharp > (this.bend ? 0.02 : 0.034) ? side : 0
    if (bend && bend !== this.bend) { this.bold = this.random() < (greedy ? 0.5 + style.wild / 2 : style.wild); this.lane = (this.random() * 2 - 1) * half }
    this.bend = bend
    const drift = !!bend && this.bold
    // Sliding, the car only turns as fast as its nose is ahead of it. So point the nose as far in as this bend needs.
    const steer = drift ? clamp(wrap(car.course + clamp(2 * car.speed * Math.sin(off) / Math.hypot(x - car.x, z - car.z) / SLIDE, -0.9, 0.9) - car.yaw) * 4, -1, 1) : clamp(off * 2.6 + wrap(car.course - car.yaw) * 0.5, -1, 1)
    const over = car.speed - limit
    return { steer, throttle: over > 0 ? 0 : 1, brake: over > 1.5 ? clamp(over / 5, 0.31) : 0, drift, light: true, pace: style.pace * keen }
  }
}
