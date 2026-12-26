import { DirectionalLight, Mesh, Scene } from 'three'
import type { Camera, Texture } from 'three'
import type { Controls } from '../sim/Car.ts'
import { clamp, wrap } from '../sim/Noise.ts'
import { SHEET } from '../sim/Path.ts'
import { Race } from '../sim/Race.ts'
import type { Mode, Options } from '../sim/Race.ts'
import type { Sheet } from '../sim/Sheets.ts'
import { CarView, GateView, PotView, pointer } from './CarView.ts'
import type { Paint } from './Paint.ts'
import { Paper } from './Paper.ts'
import { Scenery } from './Scenery.ts'

export const STEP = 1 / 120
const IDLE: Controls = { steer: 0, throttle: 0, brake: 0, drift: false }

/** A race, and everything on the desk that shows it. */
export class Board {
  readonly race: Race
  readonly scene = new Scene()
  readonly paper: Paper
  private scenery: Scenery
  private cars: CarView[]
  private pots: PotView[]
  private gates: GateView[]
  private arrow?: Mesh
  private paint: Paint
  private owed = 0
  private clock = 0
  /** The cars are off, and only the painting is left. */
  private left = false

  constructor(paint: Paint, light: Texture, sheet: Sheet, mode: Mode, options?: Options) {
    this.paint = paint; paint.clear(); paint.haste = 1
    this.race = new Race(sheet, mode, options); this.paper = new Paper(this.race, paint); this.scenery = new Scenery(sheet, paint, this.paper, mode === 'doodle')
    this.cars = this.race.racers.map(r => new CarView(r)); this.pots = this.race.pots.map(p => new PotView(p)); this.gates = this.race.gates.map(g => new GateView(g))
    const sun = new DirectionalLight('#fff4e0', 2.2); sun.position.set(-40, 90, -50)
    this.scene.environment = light; this.scene.environmentIntensity = 0.62
    this.scene.add(sun, this.paper.mesh, this.paper.caption, this.scenery.group, ...[...this.cars, ...this.pots, ...this.gates].map(v => v.group))
    if (this.gates.length) this.scene.add(this.arrow = pointer())
  }

  /** Moves everything on. `controls` is asked for before each step. */
  update(dt: number, controls: (dt: number) => Controls = () => IDLE) {
    const { race, paint } = this
    for (this.owed = Math.min(this.owed + dt, 0.1); this.owed >= STEP; this.owed -= STEP) {
      if (this.left) this.driveOff(); else race.step(STEP, controls(STEP))
    }
    paint.add(race.marks); race.marks.length = 0
  }
  /** Shows where everything has got to. */
  draw(dt: number, camera: Camera) {
    const { race, paint } = this, { you } = race
    paint.update(dt); this.paper.update(camera.position); this.scenery.update(); this.clock += dt
    this.paper.go.value = clamp(this.paper.go.value + (race.time < 0 ? dt : -dt) / 0.4)
    if (this.clock > 0.25) { this.clock = 0; this.paper.spread(race.coverage, this.left ? 1 : 0) }
    for (const c of this.cars) c.update(this.owed, dt)
    if (!this.left) for (const p of this.pots) p.update(dt)
    const next = race.gates[you.nextGate % race.gates.length]
    this.gates.forEach((g, i) => g.update(race.gates[i] === next, race.time))
    if (this.arrow && next) {
      const to = Math.atan2(next.x - you.car.x, you.car.z - next.z)
      this.arrow.visible = !this.left && race.mode !== 'doodle' && Math.hypot(next.x - you.car.x, next.z - you.car.z) > 12
      this.arrow.position.set(you.car.x + Math.sin(to) * 4, 0.1, you.car.z - Math.cos(to) * 4); this.arrow.rotation.y = -to
    }
  }

  /** Clears everything off the sheet except the paint. The cars drive away over the edge. */
  leave() { this.left = true; this.scenery.over.value = 1; this.paint.haste = 5; for (const v of [...this.pots, ...this.gates]) v.group.visible = false }
  private driveOff() {
    for (const { car } of this.race.racers) {
      const out = Math.atan2(car.x - SHEET.w / 2, SHEET.h / 2 - car.z)
      car.speed += (34 - car.speed) * STEP * 1.6; car.yaw = wrap(car.yaw + Math.max(-2, Math.min(2, wrap(out - car.yaw) * 3)) * STEP); car.course = wrap(car.course + wrap(car.yaw - car.course) * STEP * 9)
      if (Math.abs(car.x) < 900) { car.x += Math.sin(car.course) * car.speed * STEP; car.z -= Math.cos(car.course) * car.speed * STEP }
    }
  }
  dispose() { this.paper.dispose(); this.scenery.dispose(); for (const c of this.cars) c.dispose(); this.scene.clear() }
}
