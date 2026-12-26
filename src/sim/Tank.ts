import { clamp } from './Noise.ts'

/** The six pigments, then what an empty tank draws with. */
export const PIGMENTS = [
  { name: 'Crimson', hex: '#d6195a' }, { name: 'Tangerine', hex: '#f0851b' }, { name: 'Ochre', hex: '#ecb22c' },
  { name: 'Emerald', hex: '#1fa971' }, { name: 'Teal', hex: '#0f7f8c' }, { name: 'Ink', hex: '#17355e' },
] as const
export type Colour = number
export const PENCIL: Colour = 6

/** Metres that a full tank lasts: painting a wash 2 m wide, and only rolling. */
const WASH = 200, ROLL = 2600

/** The paint in a car: how much, and which colour comes out of each side. */
export class Tank {
  amount = 1
  colour: Colour
  /** The right-hand tyres' colour, while there's a second one. */
  second?: Colour
  /** Every colour that has been in here. */
  readonly had: Set<Colour>
  /** Doodling never runs out. */
  endless = false

  constructor(colour: Colour) { this.colour = colour; this.had = new Set([colour]) }
  get empty() { return this.amount <= 0 }
  /** What the left and the right leave behind. */
  get left(): Colour { return this.empty ? PENCIL : this.colour }
  get right(): Colour { return this.empty ? PENCIL : this.second ?? this.colour }

  refill(colour = this.colour) { this.had.add(colour); this.colour = colour; this.amount = clamp(this.amount + 0.5) }
  split(colour: Colour) { this.had.add(colour); this.second = colour }
  /** Uses what it takes to go this far. `width` is the wash's, or 0 for rolling (m). */
  use(metres: number, width: number) { if (!this.endless) this.amount = Math.max(0, this.amount - metres * (width / 2 / WASH + 1 / ROLL)) }
}
