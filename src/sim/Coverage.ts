import { SHEET } from './Path.ts'
import { FINE } from './Sheets.ts'
import type { Colour } from './Tank.ts'

/** The size of a square (m). */
const CELL = 1 / FINE
const COLS = SHEET.w / CELL, ROWS = SHEET.h / CELL

/** Whose paint is on top, square by square. It's what the paint result counts, and it knows nothing about how the paint looks. */
export class Coverage {
  static readonly cols = COLS
  static readonly rows = ROWS
  /** 0 for bare paper, or the racer's number plus 1. */
  readonly owner = new Uint8Array(COLS * ROWS)
  private colour = new Uint8Array(COLS * ROWS)
  private road = new Uint8Array(COLS * ROWS)
  private counts: number[]
  private total = 0

  /** `counts` says which squares do, by number, or by where they are (m). Paint can go anywhere, but only what's on the road is anybody's. */
  constructor(racers: number, counts: (i: number, x: number, z: number) => boolean) {
    this.counts = Array<number>(racers).fill(0)
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) if (counts(j * COLS + i, (i + 0.5) * CELL, (j + 0.5) * CELL)) { this.road[j * COLS + i] = 1; this.total++ }
  }

  /** Paints from one spot to another, `half` a width to each side. */
  paint(racer: number, colour: Colour, x0: number, z0: number, x1: number, z1: number, half: number) {
    const dx = x1 - x0, dz = z1 - z0, l = dx * dx + dz * dz || 1
    const lo = (a: number, b: number, n: number) => Math.max(0, Math.min(n, Math.floor((Math.min(a, b) - half) / CELL))), hi = (a: number, b: number, n: number) => Math.min(n, Math.ceil((Math.max(a, b) + half) / CELL))
    for (let j = lo(z0, z1, ROWS), jj = hi(z0, z1, ROWS); j < jj; j++) for (let i = lo(x0, x1, COLS), ii = hi(x0, x1, COLS); i < ii; i++) {
      const x = (i + 0.5) * CELL - x0, z = (j + 0.5) * CELL - z0, t = Math.max(0, Math.min(1, (x * dx + z * dz) / l))
      if ((x - dx * t) ** 2 + (z - dz * t) ** 2 > half * half) continue
      const at = j * COLS + i, was = this.owner[at]!
      this.colour[at] = colour
      if (was === racer + 1) continue
      this.owner[at] = racer + 1
      if (this.road[at]) { this.counts[racer]!++; if (was) this.counts[was - 1]!-- }
    }
  }
  /** The colour on top of every square, to keep: 0 for bare paper, or the colour plus 1. */
  get colours() { return this.owner.map((o, i) => o && this.colour[i]! + 1) }
  /** Puts that back on a bare sheet. It's all the first racer's now. */
  restore(colours: Uint8Array) { colours.forEach((c, i) => { if (c) { this.owner[i] = 1; this.colour[i] = c - 1; if (this.road[i]) this.counts[0]!++ } }) }
  /** How much of the road is this racer's, from 0 to 1. */
  share(racer: number) { return this.counts[racer]! / this.total }
  /** How much of the road is anyone's. */
  get painted() { return this.counts.reduce((a, b) => a + b, 0) / this.total }
  /** The colour on top at a spot, if there is any paint there. */
  colourAt(x: number, z: number): Colour | undefined {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL)
    return i < 0 || j < 0 || i >= COLS || j >= ROWS || !this.owner[j * COLS + i] ? undefined : this.colour[j * COLS + i]
  }
}
