import { PerspectiveCamera, Vector3 } from 'three'
import { CAR } from '../sim/Car.ts'
import { lerp, smooth } from '../sim/Noise.ts'
import { SHEET } from '../sim/Path.ts'

const TILT = 25 * Math.PI / 180, FOV = 30
/** What it shows from top to bottom, standing still and flat out, and at least from side to side (m). */
const NEAR = 29, FAR = 37, ACROSS = 25
/** Before the start it looks this far ahead, half way from you to the arrow after the line, and shows this much (m). */
const AHEAD = 10, WAITING = 41

/** Looks down at the paper from above, with the top of the page always at the top. */
export class Overhead {
  readonly camera = new PerspectiveCamera(FOV, 1, 1, 600)
  private at = new Vector3(SHEET.w / 2, 0, SHEET.h / 2)
  private tall = NEAR
  private lead = { x: 0, z: 0 }
  /** 0 while following a car, 1 when the whole sheet is in view. */
  private up = 0
  private aspect = 1
  /** Where the sheet can go when it's all in view, as shares of the screen: covered from the right, and from the bottom. */
  private free = { right: 0, bottom: 0 }
  /** The share of the screen that's under your thumbs. The car stays above it. */
  thumbs = 0
  /** The same, on its side. That only matters before the start, when you're near the bottom and can't drive out from under the buttons. */
  low = 0

  resize(w: number, h: number) { this.aspect = w / h; this.camera.aspect = this.aspect; this.camera.updateProjectionMatrix() }

  /** `waiting` is for the start. `whole` rises until the sheet fits in what `right` and `bottom` leave uncovered. */
  follow(dt: number, car: { x: number; z: number; course: number; speed: number }, waiting: boolean, whole: boolean, right = 0, bottom = 0, still = false) {
    const ease = (rate: number) => 1 - Math.exp(-rate * dt), fast = Math.abs(car.speed) / CAR.top, start = WAITING + 24 * this.low
    this.lead.x += (Math.sin(car.course) * (waiting ? AHEAD : car.speed * 0.36) - this.lead.x) * ease(2.2); this.lead.z += (-Math.cos(car.course) * (waiting ? AHEAD : car.speed * 0.3) + (waiting ? this.low / 4 * start : 0) - this.lead.z) * ease(2.2)
    this.tall += ((waiting ? start : lerp(NEAR, FAR, fast)) - this.tall) * ease(1.1)
    this.up = still ? Number(whole) : whole ? Math.min(1, this.up + dt / 2.6) : Math.max(0, this.up - dt / 1.2)
    this.free.right += (right - this.free.right) * (still ? 1 : ease(3)); this.free.bottom += (bottom - this.free.bottom) * (still ? 1 : ease(3))
    const k = smooth(0, 1, this.up), wide = 1 - this.free.right, high = 1 - this.free.bottom
    const close = Math.max(this.tall, Math.min(ACROSS / this.aspect, 60)), all = Math.max((SHEET.h + 9) / high, (SHEET.w + 9) / wide / this.aspect), tall = lerp(close, all, k)
    // Nothing beyond the paper is worth looking at, so stop before there's too much desk.
    const keep = (v: number, size: number, show: number) => { const room = Math.max(0, size / 2 + 1.5 - show / 2); return size / 2 + Math.max(-room, Math.min(room, v - size / 2)) }
    const shy = this.thumbs / 2 * close, x = keep(car.x + this.lead.x, SHEET.w, close * this.aspect), z = keep(car.z + this.lead.z, SHEET.h, close * (1 - this.thumbs)) + shy
    this.at.x = lerp(x, SHEET.w / 2 + this.free.right / 2 * all * this.aspect, k); this.at.z = lerp(z, SHEET.h / 2 + this.free.bottom / 2 * all, k)
    const tilt = lerp(TILT, 0, k), far = tall / 2 / Math.tan(FOV * Math.PI / 360), { camera } = this
    camera.position.set(this.at.x, Math.cos(tilt) * far, this.at.z + Math.sin(tilt) * far); camera.up.set(0, 0, -1); camera.lookAt(this.at)
  }
}
