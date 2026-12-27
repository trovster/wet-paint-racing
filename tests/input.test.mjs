import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { modules } from './harness.mjs'

globalThis.addEventListener = () => {}
globalThis.document = { addEventListener() {}, querySelectorAll: () => [] }
const { server, result: [{ Input }, { Car, CAR }] } = await modules(['game/Input', 'sim/Car'])
after(() => server.close())

/** The steering pad, 200 px wide, and a way to put fingers on it. */
function pad() {
  const on = {}, drift = {}, held = new Set(), input = new Input()
  input.bind({ classList: { add() {}, toggle() {} }, addEventListener: (type, f) => { drift[type] = f }, setPointerCapture() {} }, 'drift')
  input.bindSteer({
    querySelectorAll: () => [0, 1].map(() => ({ classList: { toggle() {} } })), getBoundingClientRect: () => ({ left: 0, width: 200 }),
    addEventListener: (type, f) => { on[type] = f }, setPointerCapture: id => held.add(id), hasPointerCapture: id => held.has(id),
  })
  const finger = (type, clientX = 0, pointerId = 1) => { on[type]({ clientX, pointerId, preventDefault() {} }); if (type === 'pointerup') held.delete(pointerId) }
  const steer = seconds => { let c; for (let t = 0; t < seconds - 1e-9; t += 1 / 120) c = input.controls(1 / 120); return c.steer }
  return { finger, steer, drift: type => drift[type]({ pointerId: 9, preventDefault() {} }) }
}

test('each half of the pad steers its own way, a thumb can slide across, and letting go straightens up', () => {
  const { finger, steer } = pad()
  finger('pointermove', 50); assert.equal(steer(1), 0, 'nothing is down yet')
  finger('pointerdown', 50); assert.equal(steer(1), -0.5)
  finger('pointermove', 150); assert.equal(steer(1), 0.5)
  finger('pointermove', 900); assert.equal(steer(1), 0.5, 'off the end of the pad')
  finger('pointerup', 900); assert.equal(steer(0.2), 0)
})
test('a tap only nudges it', () => { const { finger, steer } = pad(); finger('pointerdown', 150); assert.ok(steer(0.1) < 0.32) })
test('one finger letting go leaves the other', () => { const { finger, steer } = pad(); finger('pointerdown', 150, 1); finger('pointerdown', 50, 2); assert.equal(steer(1), 0); finger('pointerup', 50, 2); assert.equal(steer(1), 0.5) })
test('a thumb turns it further in a drift, and comes straight back after', () => {
  const { finger, steer, drift } = pad()
  finger('pointerdown', 150); drift('pointerdown'); assert.equal(steer(1), 0.8)
  drift('pointerup'); assert.equal(steer(0.1), 0.5)
})
test('holding an arrow at full speed never makes it slide', () => {
  const { finger, steer } = pad(), car = new Car()
  finger('pointerdown', 150); car.speed = CAR.top
  for (let t = 0; t < 2; t += 1 / 120) { car.step(1 / 120, { steer: steer(1 / 120), throttle: 1, brake: 0, drift: false }); assert.ok(!car.sliding) }
})
