import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { modules } from './harness.mjs'

const { server, result: [{ SHEETS, pathOf }, { HALF, SHEET }] } = await modules(['sim/Sheets', 'sim/Path'])
after(() => server.close())
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a))

test('there are eight sheets, each with its own name', () => {
  assert.equal(SHEETS.length, 8)
  assert.equal(new Set(SHEETS.flatMap(s => [s.id, s.name])).size, 16)
})

for (const sheet of SHEETS) test(`${sheet.name} closes, fits and keeps clear of itself`, () => {
  const path = pathOf(sheet), L = path.length, at = Array.from({ length: Math.floor(L) }, (_, s) => path.at(s))
  assert.ok(L > 230 && L < 480, `${L} m`)
  const a = path.at(0), b = path.at(L)
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 1e-6)
  for (const [s, f] of at.entries()) {
    const next = path.at(s + 1)
    assert.ok(Math.abs(Math.hypot(next.x - f.x, next.z - f.z) - 1) < 0.06, `gap at ${s}`)
    assert.ok(Math.abs(wrap(next.heading - f.heading)) < 0.3, `kink at ${s}`)
    assert.ok(Math.abs(f.curve) < 1 / (HALF + 0.6), `the bend at ${s} is tighter than the road is wide: ${1 / f.curve}`)
    assert.ok(f.x > HALF + 4 && f.z > HALF + 4 && f.x < SHEET.w - HALF - 4 && f.z < SHEET.h - HALF - 4, `off the paper at ${s}: ${f.x}, ${f.z}`)
  }
  // Anywhere that two parts of the road overlap has to be a crossing.
  const close = []
  for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
    const round = Math.min(j - i, at.length - j + i)
    if (round > 24 && Math.hypot(at[i].x - at[j].x, at[i].z - at[j].z) < 2 * HALF + 1) close.push([i, j])
  }
  if (!sheet.crossings) return assert.deepEqual(close, [], `it touches itself: ${close.slice(0, 3).join(' and ')}`)
  const places = []
  for (const [i] of close) if (!places.some(p => Math.hypot(at[i].x - p.x, at[i].z - p.z) < 25)) places.push(at[i])
  assert.equal(places.length, sheet.crossings)
})

test('a spot on the road knows where it is, even at the crossing', () => {
  const path = pathOf(SHEETS.find(s => s.crossings))
  for (let s = 0; s < path.length; s += 3) for (const d of [-2.5, 0, 2.5]) {
    const f = path.at(s), p = path.project(f.x + Math.cos(f.heading) * d, f.z + Math.sin(f.heading) * d, s - 1)
    assert.ok(Math.abs(wrap((p.s - s) / path.length * 2 * Math.PI)) * path.length / 2 / Math.PI < 0.5 && Math.abs(p.d - d) < 0.25, `${s} ${d}: ${JSON.stringify(p)}`)
  }
})

test('the start grid is on a fairly straight piece of road', () => {
  for (const sheet of SHEETS) for (let s = -20; s < 8; s++) assert.ok(Math.abs(pathOf(sheet).at(s).curve) < 0.075, `${sheet.name} at ${s}: ${pathOf(sheet).at(s).curve}`)
})
