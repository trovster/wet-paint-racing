import type { Controls } from '../sim/Car.ts'

export type Control = 'left' | 'right' | 'go' | 'brake' | 'drift' | 'use' | 'pause' | 'mute'
const KEYS: Record<string, Control> = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'go', KeyW: 'go', ArrowDown: 'brake', KeyS: 'brake',
  Space: 'drift', ShiftLeft: 'use', ShiftRight: 'use', KeyE: 'use', KeyP: 'pause', Escape: 'pause', KeyM: 'mute',
}

/** How far a thumb turns the wheel: on the grip, and drifting. An arrow is all or nothing, and any further the tyres let go by themselves. */
const THUMB = { grip: 0.5, drift: 0.8 }

/** Keys and fingers are separate sources, so letting go of one never lets go of another. */
export class Input {
  private held = new Map<Control, Set<string>>()
  private pressed = new Set<Control>()
  private controller = new AbortController()
  private steer = 0
  /** Driving. Otherwise the keys are left for the menus. */
  active = false
  /** Goes by itself, as there's no spare thumb for it. */
  auto = false

  constructor() {
    const { signal } = this.controller
    addEventListener('keydown', e => {
      const c = KEYS[e.code]
      if (e.target instanceof HTMLInputElement && e.target.type === 'text') return // somebody's typing a name
      if (!c || e.metaKey || e.ctrlKey || e.altKey || !this.active && c !== 'pause' && c !== 'mute') return
      if (this.active && e.code === 'Space' && e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible')) return
      e.preventDefault()
      if (c !== 'pause' && c !== 'mute') this.auto = false
      if (!e.repeat) this.press(c, 'key:' + e.code)
    }, { signal })
    addEventListener('keyup', e => { const c = KEYS[e.code]; if (c) this.release(c, 'key:' + e.code) }, { signal })
    addEventListener('blur', () => this.clear(), { signal })
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.clear() }, { signal })
  }
  bind(el: HTMLElement, control: Control) {
    const up = (e: PointerEvent) => { this.release(control, 'ptr:' + e.pointerId); el.classList.toggle('pressed', this.is(control)) }
    el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture(e.pointerId); this.press(control, 'ptr:' + e.pointerId); el.classList.add('pressed') })
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(type, up)
    el.addEventListener('contextmenu', e => e.preventDefault())
  }
  /** One pad with an arrow at each end. Whichever half the thumb is on is held, and it can slide across. */
  bindSteer(el: HTMLElement) {
    const arrows = el.querySelectorAll('svg'), show = () => (['left', 'right'] as const).forEach((c, i) => arrows[i]!.classList.toggle('pressed', this.is(c)))
    const hold = (e: PointerEvent) => {
      if (!el.hasPointerCapture(e.pointerId)) return
      const r = el.getBoundingClientRect(), right = e.clientX > r.left + r.width / 2, source = 'ptr:' + e.pointerId
      this.release(right ? 'left' : 'right', source); this.press(right ? 'right' : 'left', source); show()
    }
    const up = (e: PointerEvent) => { for (const c of ['left', 'right'] as const) this.release(c, 'ptr:' + e.pointerId); show() }
    el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture(e.pointerId); this.auto = true; hold(e) })
    el.addEventListener('pointermove', hold)
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(type, up)
    el.addEventListener('contextmenu', e => e.preventDefault())
  }
  /** One press, let go of straight away. */
  tap(c: Control) { this.pressed.add(c) }
  private press(c: Control, source: string) {
    if (!this.is(c)) this.pressed.add(c)
    let set = this.held.get(c)
    if (!set) this.held.set(c, set = new Set())
    set.add(source)
  }
  private release(c: Control, source: string) { this.held.get(c)?.delete(source) }
  private is(c: Control) { return (this.held.get(c)?.size ?? 0) > 0 }
  /** Whether it has been pressed since the last time you asked. */
  took(c: Control) { return this.pressed.delete(c) }
  clear() {
    this.held.clear(); this.pressed.clear(); this.steer = 0
    for (const el of document.querySelectorAll('.pressed')) el.classList.remove('pressed')
  }
  /** Call once for each step. Steering eases towards a key, more gently and not as far towards a thumb, and faster back to the middle. */
  controls(dt: number): Controls {
    const lock = !this.auto ? 1 : this.is('drift') ? THUMB.drift : THUMB.grip, target = ((this.is('right') ? 1 : 0) - (this.is('left') ? 1 : 0)) * lock
    const rate = target * this.steer < 0 || Math.abs(target) < Math.abs(this.steer) ? 9 : this.auto ? 2.5 : 5
    this.steer += Math.sign(target - this.steer) * Math.min(Math.abs(target - this.steer), rate * dt)
    const brake = this.is('brake') ? 1 : 0
    return { steer: this.steer, throttle: brake ? 0 : this.auto || this.is('go') ? 1 : 0, brake, drift: this.is('drift') }
  }
  dispose() { this.controller.abort(); this.clear() }
}
