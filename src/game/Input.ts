import type { Controls } from '../sim/Car.ts'
import { clamp, wrap } from '../sim/Noise.ts'

export type Control = 'left' | 'right' | 'go' | 'brake' | 'drift' | 'use' | 'pause' | 'mute'
const KEYS: Record<string, Control> = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'go', KeyW: 'go', ArrowDown: 'brake', KeyS: 'brake',
  Space: 'drift', ShiftLeft: 'use', ShiftRight: 'use', KeyE: 'use', KeyP: 'pause', Escape: 'pause', KeyM: 'mute',
}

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
  /** Where the thumbstick is pushed: x to the right, z down the page, up to 1 long. */
  private stick?: { x: number; z: number }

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
  /** Turns an element into a thumbstick. Its first child is the knob, and it's centred wherever the thumb comes down. */
  bindStick(el: HTMLElement) {
    const knob = el.firstElementChild as HTMLElement
    let id = -1, cx = 0, cz = 0
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return
      const reach = el.clientWidth * 0.34
      let x = (e.clientX - cx) / reach, z = (e.clientY - cz) / reach
      const l = Math.hypot(x, z); if (l > 1) { x /= l; z /= l }
      this.stick = { x, z }; knob.style.translate = `${x * reach}px ${z * reach}px`
    }
    const up = (e: PointerEvent) => { if (e.pointerId === id) { id = -1; this.stick = undefined; knob.style.translate = '' } }
    el.addEventListener('pointerdown', e => {
      e.preventDefault()
      if (id >= 0) return
      const r = el.getBoundingClientRect()
      id = e.pointerId; cx = r.left + r.width / 2; cz = r.top + r.height / 2; el.setPointerCapture(id); this.auto = true; move(e)
    })
    el.addEventListener('pointermove', move)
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
    this.held.clear(); this.pressed.clear(); this.stick = undefined; this.steer = 0
    for (const el of document.querySelectorAll<HTMLElement>('.pressed')) el.classList.remove('pressed')
  }
  /** Call once for each step. Steering eases towards a key, and faster back to the middle. */
  controls(dt: number, { yaw, speed }: { yaw: number; speed: number }): Controls {
    let target = (this.is('right') ? 1 : 0) - (this.is('left') ? 1 : 0), eager = 1
    if (this.stick) {
      // Push the way you want to go, and the car steers itself round to it. Backwards, that takes the other lock.
      const { x, z } = this.stick, push = Math.hypot(x, z)
      target = push < 0.2 ? 0 : clamp(wrap(Math.atan2(x, -z) - yaw) * 2, -1, 1) * (speed < 0 ? -1 : 1); eager = 2
    }
    const rate = (target === 0 || Math.sign(target) !== Math.sign(this.steer) ? 9 : 5) * eager
    this.steer += Math.sign(target - this.steer) * Math.min(Math.abs(target - this.steer), rate * dt)
    const brake = this.is('brake') ? 1 : 0
    return { steer: this.steer, throttle: brake ? 0 : this.auto || this.is('go') ? 1 : 0, brake, drift: this.is('drift') }
  }
  dispose() { this.controller.abort(); this.clear() }
}
