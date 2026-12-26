import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { modules } from './harness.mjs'

globalThis.addEventListener = () => {}
globalThis.document = { addEventListener() {}, querySelectorAll: () => [] }
const { server, result: [{ Input }] } = await modules(['game/Input'])
after(() => server.close())

/** The steering pad, 200 px wide, and a way to put fingers on it. */
function pad() {
  const on = {}, held = new Set(), input = new Input()
  input.bindSteer({
    querySelectorAll: () => [0, 1].map(() => ({ classList: { toggle() {} } })), getBoundingClientRect: () => ({ left: 0, width: 200 }),
    addEventListener: (type, f) => { on[type] = f }, setPointerCapture: id => held.add(id), hasPointerCapture: id => held.has(id),
  })
  const finger = (type, clientX = 0, pointerId = 1) => { on[type]({ clientX, pointerId, preventDefault() {} }); if (type === 'pointerup') held.delete(pointerId) }
  const steer = seconds => { let c; for (let t = 0; t < seconds - 1e-9; t += 1 / 120) c = input.controls(1 / 120); return c.steer }
  return { finger, steer }
}

test('each half of the pad steers its own way, a thumb can slide across, and letting go straightens up', () => {
  const { finger, steer } = pad()
  finger('pointermove', 50); assert.equal(steer(1), 0, 'nothing is down yet')
  finger('pointerdown', 50); assert.equal(steer(1), -1)
  finger('pointermove', 150); assert.equal(steer(1), 1)
  finger('pointermove', 900); assert.equal(steer(1), 1, 'off the end of the pad')
  finger('pointerup', 900); assert.equal(steer(0.2), 0)
})
test('a tap only nudges it', () => { const { finger, steer } = pad(); finger('pointerdown', 150); assert.ok(steer(0.1) < 0.32) })
test('one finger letting go leaves the other', () => { const { finger, steer } = pad(); finger('pointerdown', 150, 1); finger('pointerdown', 50, 2); assert.equal(steer(1), 0); finger('pointerup', 50, 2); assert.equal(steer(1), 1) })
