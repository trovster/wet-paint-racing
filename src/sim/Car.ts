import { clamp, lerp, smooth, wrap } from './Noise.ts'

export interface Controls { /** -1 left to 1 right */ steer: number; throttle: number; brake: number; drift: boolean }
export const CAR = {
  top: 26, // m/s
  accel: 17, // m/s², from a standstill
  brake: 30, // m/s²
  turn: 3.3, // fastest turn (rad/s)
  length: 2.7, // m
  width: 1.45,
}
/** How fast the way it's going catches up with the way it's pointing (per second): on the grip, and sliding. */
const GRIP = 9.5
export const SLIDE = 2.7
/** Grip lets go from this share of the hardest cornering there is. */
const LETS_GO = 0.6
/** A drift this long gives a push when it straightens (s). */
const HELD = 1
const KICK = { long: 0.7, more: 5 } // seconds, and m/s over the top speed
/** The hardest cornering there is (m/s²). */
const HARDEST = CAR.top * CAR.turn * 0.62

/** The turn on offer at a speed. It's never nothing, so nobody gets stuck facing a barrier. */
export const turnRate = (v: number) => CAR.turn * clamp(0.3 + v / 7) * (1 - 0.38 * clamp(v / CAR.top))
/** The fastest that a bend can be driven on the grip. */
export function cornerSpeed(curve: number) {
  let v = CAR.top
  while (v > 5 && v * Math.abs(curve) > turnRate(v) * 0.93) v -= 0.5
  return v
}

/** A small car, seen from above. It's easy to slide and easy to catch: the nose turns first, and the car follows it round. */
export class Car {
  x = 0
  z = 0
  /** Where the nose points, and where it's going. Both are clockwise from the top of the page. */
  yaw = 0
  course = 0
  speed = 0
  /** How far the tyres have let go, 0 to 1. */
  slide = 0
  /** How long this drift has lasted (s). */
  held = 0
  /** Seconds of push left. */
  kick = 0
  /** Seconds of driving on someone's wet blot left. */
  slippery = 0
  braking = false

  place(x: number, z: number, heading: number) { this.x = x; this.z = z; this.yaw = this.course = heading; this.speed = this.slide = this.held = this.kick = this.slippery = 0 }
  /** The angle between the nose and the way it's going: positive when the nose is to the right. */
  get slip() { return wrap(this.yaw - this.course) }
  get drifting() { return this.slide > 0.35 && Math.abs(this.slip) > 0.17 && this.speed > 5 }

  /** `pace` holds a rival back or helps it along. Returns true when a drift pays off with a push. */
  step(dt: number, { steer, throttle, brake, drift }: Controls, pace = 1): boolean {
    let slip = this.slip, turn = steer * turnRate(this.speed)
    const hard = Math.abs(turn * this.speed) / HARDEST, turning = Math.abs(steer) > 0.12 && this.speed > 7
    const loose = Math.max(turning && (drift || brake > 0.5 && this.speed > 11) ? 1 : 0, 0.55 * smooth(LETS_GO, 1.25, hard), this.slippery > 0 ? 0.9 : 0)
    this.slide += (loose - this.slide) * (1 - Math.exp(-(loose > this.slide ? 9 : 4.5) * dt))
    // Sliding swings the tail out, but the further it's out the less it wants to go: that's what makes it easy to catch.
    turn *= 1 + 0.45 * this.slide
    if (turn * slip > 0) turn *= 1 - 0.92 * smooth(0.45, 1.05, Math.abs(slip))
    this.yaw = wrap(this.yaw + turn * dt)
    slip = this.slip
    this.course = wrap(this.course + slip * (1 - Math.exp(-lerp(GRIP, SLIDE, this.slide) * dt)))
    this.kick = Math.max(0, this.kick - dt); this.slippery = Math.max(0, this.slippery - dt)
    this.braking = brake > 0.3 && this.speed > 2
    const top = (CAR.top + (this.kick > 0 ? KICK.more : 0)) * pace, drag = 0.1 * Math.abs(turn) + 0.72 * Math.abs(Math.sin(slip)) * this.slide + 0.5 * Math.sin(slip) ** 2
    this.speed += (this.braking ? -CAR.brake * brake : CAR.accel * throttle * (1 - this.speed / top) * (this.kick > 0 ? 2.2 : 1) - 1.6 * (1 - throttle)) * dt
    this.speed = Math.max(0, this.speed * (1 - drag * dt))
    this.x += Math.sin(this.course) * this.speed * dt; this.z -= Math.cos(this.course) * this.speed * dt
    if (this.drifting) this.held += dt
    else if (this.held && Math.abs(slip) < 0.17) {
      const paid = this.held >= HELD && this.speed > 8
      this.held = 0
      if (paid) { this.push(); return true }
    }
    return false
  }
  push() { this.kick = KICK.long; this.speed += 2 }

  /** Slides along something, instead of through it. `heading` is along it, and `out` is 1 if it's on the right. Returns how hard it hit (m/s). */
  scrape(heading: number, out: 1 | -1) {
    const back = Math.cos(this.course - heading) < 0, along = heading + (back ? Math.PI : 0), side = back ? -out : out, rel = wrap(this.course - along)
    if (rel * side <= 0) return 0
    const hit = this.speed * Math.abs(Math.sin(rel))
    this.course = wrap(along + rel * 0.1); this.speed = Math.max(3, this.speed - hit * 0.5)
    const nose = wrap(this.yaw - along)
    if (nose * side > 0) this.yaw = wrap(along + nose * 0.86)
    return hit
  }
}
