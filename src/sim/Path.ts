import { clamp, wrap } from './Noise.ts'

export type Point = readonly [x: number, z: number]
/** The sheet of paper, in metres. x runs right and z runs down the page, from the top left corner. */
export const SHEET = { w: 128, h: 96 }
/** From the centre line to the edge of the road (m). */
export const HALF = 3.8
/** Between two samples of the centre line (m). */
const STEP = 0.5
/** The start grid needs this much fairly straight road behind and in front of the line (m). */
const GRID = [24, 12] as const

/** The road at one point. Heading is clockwise from the top of the page, so forward is (sin, -cos) and right is (cos, sin). */
export interface Frame { x: number; z: number; heading: number; /** 1 / radius, positive to the right. */ curve: number }

/** A closed centre line through some points: smooth, and measured in metres. s = 0 is the start line, on the straightest part. */
export class Path {
  readonly length: number
  private n: number
  private xs: Float64Array
  private zs: Float64Array
  private headings: Float64Array
  private curves: Float64Array

  constructor(points: readonly Point[]) {
    const fine: Point[] = [], N = points.length, at = (i: number) => points[(i + N) % N]!
    for (let i = 0; i < N; i++) for (let k = 0; k < 40; k++) {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], t = k / 40
      const f = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)
      fine.push([f(0), f(1)])
    }
    const far = [0]
    fine.forEach((p, i) => { const q = fine[(i + 1) % fine.length]!; far.push(far[i]! + Math.hypot(q[0] - p[0], q[1] - p[1])) })
    this.length = far.at(-1)!
    const n = this.n = Math.round(this.length / STEP), xs = new Float64Array(n), zs = new Float64Array(n)
    for (let i = 0, j = 0; i < n; i++) {
      const s = i / n * this.length
      while (far[j + 1]! < s) j++
      const t = (s - far[j]!) / (far[j + 1]! - far[j]!), p = fine[j]!, q = fine[(j + 1) % fine.length]!
      xs[i] = p[0] + (q[0] - p[0]) * t; zs[i] = p[1] + (q[1] - p[1]) * t
    }
    const heading = (i: number) => { const a = (i - 2 + n) % n, b = (i + 2) % n; return Math.atan2(xs[b]! - xs[a]!, zs[a]! - zs[b]!) }
    const curve = (i: number) => wrap(heading((i + 3) % n) - heading((i - 3 + n) % n)) / (6 * this.length / n)
    // Start where the road is straightest.
    const bends = Array.from({ length: n }, (_, i) => Math.abs(curve(i)))
    let first = 0, least = Infinity
    for (let i = 0; i < n; i++) {
      let worst = 0
      for (let k = -GRID[0] / STEP; k < GRID[1] / STEP; k++) worst = Math.max(worst, bends[(i + k + n) % n]!)
      if (worst < least) { least = worst; first = i }
    }
    const turn = (f: (i: number) => number) => Float64Array.from({ length: n }, (_, i) => f((i + first) % n))
    this.xs = turn(i => xs[i]!); this.zs = turn(i => zs[i]!); this.headings = turn(heading); this.curves = turn(curve)
  }

  /** The road at a distance from the start line. Any number will do: it goes round and round. */
  at(s: number): Frame {
    const f = ((s / this.length) % 1 + 1) % 1 * this.n, i = Math.floor(f) % this.n, j = (i + 1) % this.n, t = f - Math.floor(f)
    return {
      x: this.xs[i]! + (this.xs[j]! - this.xs[i]!) * t, z: this.zs[i]! + (this.zs[j]! - this.zs[i]!) * t,
      heading: this.headings[i]! + wrap(this.headings[j]! - this.headings[i]!) * t, curve: this.curves[i]! + (this.curves[j]! - this.curves[i]!) * t,
    }
  }

  /**
   * How far round a spot is, and how far to the right of the centre line. Say where it was `near` a moment ago, or the two roads at a
   * crossing would be confused.
   */
  project(x: number, z: number, near?: number, within = 10): { s: number; d: number } {
    const { n, xs, zs } = this, step = this.length / n
    let best = 0, least = Infinity
    const from = near === undefined ? 0 : Math.round((near - within) / step), to = near === undefined ? n : Math.round((near + within) / step)
    for (let k = from; k < to; k++) {
      const i = (k % n + n) % n, d = (x - xs[i]!) ** 2 + (z - zs[i]!) ** 2
      if (d < least) { least = d; best = i }
    }
    const h = this.headings[best]!, dx = x - xs[best]!, dz = z - zs[best]!, along = clamp(dx * Math.sin(h) - dz * Math.cos(h), -step, step)
    return { s: (best * step + along + this.length) % this.length, d: dx * Math.cos(h) + dz * Math.sin(h) }
  }

  /** Distance from the centre line, whichever part is nearest (m). */
  distance(x: number, z: number) {
    let least = Infinity
    for (let i = 0; i < this.n; i++) least = Math.min(least, (x - this.xs[i]!) ** 2 + (z - this.zs[i]!) ** 2)
    return Math.sqrt(least)
  }
}
