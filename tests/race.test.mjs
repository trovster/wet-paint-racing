import assert from 'node:assert/strict'
import { after, describe, test } from 'node:test'
import { modules } from './harness.mjs'

const { server, result: [{ Car, CAR, cornerSpeed }, { Tank, PENCIL }, { Race, TURF, LAPS }, { SHEETS, sheetOf }, { makesWay, ROOM }, { Coverage }, { frame }] } = await modules(['sim/Car', 'sim/Tank', 'sim/Race', 'sim/Sheets', 'sim/Folio', 'sim/Coverage', 'game/Print'])
after(() => server.close())
const DT = 1 / 120, idle = { steer: 0, throttle: 0, brake: 0, drift: false }
/** Runs a race with everyone driving themselves, until it's over or time is up. */
function run(sheet, mode, options, limit = 240, each) {
  const race = new Race(sheet, mode, { auto: true, ...options })
  while (!race.over && race.time < limit) { race.step(DT, idle); each?.(race); race.marks.length = race.events.length = 0 }
  return race
}

test('it counts 3, 2, 1 and goes', () => {
  const race = new Race(sheetOf('first-wash'), 'race', { auto: true }), said = []
  while (race.time < 0.5) { race.step(DT, idle); said.push(...race.events.splice(0).filter(e => ['count', 'go'].includes(e.type)).map(e => e.type === 'go' ? 'go' : e.n)) }
  assert.deepEqual(said, [3, 2, 1, 'go'])
})

describe('the car', () => {
  /** Turns right through a quarter, and says how long it took and how much it slid. */
  const bend = drift => {
    const car = new Car(); car.speed = 20
    let slid = 0, time = 0
    for (; car.course < Math.PI / 2 && time < 6; time += DT) { const was = car.speed * DT; car.step(DT, { steer: drift ? 0.9 : 0.55, throttle: 1, brake: 0, drift }); if (car.drifting) slid += was }
    return { car, slid, time }
  }
  test('it gets up to speed in a few seconds, and never past the top', () => {
    const car = new Car()
    for (let t = 0; t < 4; t += DT) car.step(DT, { ...idle, throttle: 1 })
    assert.ok(car.speed > CAR.top * 0.85 && car.speed <= CAR.top, `${car.speed}`)
  })
  test('gentle steering grips, and the drift button lets go', () => {
    assert.equal(bend(false).slid, 0)
    const d = bend(true)
    assert.ok(d.slid > 8, `${d.slid} m`)
    assert.ok(d.car.speed < bend(false).car.speed - 1, 'sliding costs speed')
  })
  test('a slide never becomes a spin, however long it is held', () => {
    const car = new Car(); car.speed = 25
    for (let t = 0; t < 8; t += DT) { car.step(DT, { steer: 1, throttle: 1, brake: 0, drift: true }); assert.ok(Math.abs(car.slip) < 1.1, `${car.slip}`) }
  })
  test('letting go catches it within a second, and a long drift gives a push', () => {
    const car = new Car(); car.speed = 22
    for (let t = 0; t < 1.5; t += DT) car.step(DT, { steer: 1, throttle: 1, brake: 0, drift: true })
    let pushed = false
    for (let t = 0; t < 1; t += DT) pushed = car.step(DT, { ...idle, throttle: 1 }) || pushed
    assert.ok(pushed && Math.abs(car.slip) < 0.05)
  })
  test('a barrier costs speed and never turns it round', () => {
    for (const course of [0.3, 0.9, 1.4]) { const car = new Car(); car.speed = 24; car.course = car.yaw = course; const hit = car.scrape(0, 1); assert.ok(hit > 0 && car.speed < 24 && Math.abs(car.course) < 0.2 && Math.abs(car.slip) < Math.PI / 2) }
  })
  test('tighter bends are slower', () => { assert.equal(cornerSpeed(0), CAR.top); assert.ok(cornerSpeed(1 / 6) < cornerSpeed(1 / 12)) })
})

describe('the handbrake', () => {
  /** Drives straight on from 24 m/s for two seconds. */
  const straight = drift => {
    const race = new Race(sheetOf('blank-page'), 'doodle'), { car } = race.you
    race.pots.length = 0; car.place(64, 90, 0); car.speed = 24
    for (let t = 0; t < 2; t += DT) race.step(DT, { steer: 0, throttle: 1, brake: 0, drift })
    return { speed: car.speed, painted: race.coverage.share(0), kick: car.kick }
  }
  test('it paints on a straight too, and slows you down', () => {
    const off = straight(false), on = straight(true)
    assert.equal(off.painted, 0); assert.ok(on.painted > 0.002, `${on.painted}`)
    assert.ok(on.speed < 14 && on.speed > 5 && off.speed > 20, `${on.speed} ${off.speed}`)
    assert.equal(on.kick, 0, 'only a slide pays off with a push')
  })
  test('without the engine it stops the car', () => { const car = new Car(); car.speed = 24; for (let t = 0; t < 6; t += DT) car.step(DT, { ...idle, drift: true }); assert.equal(car.speed, 0) })
})

describe('reversing', () => {
  test('the brake stops the car, then backs it up slowly, and the engine takes over again', () => {
    const car = new Car(); car.speed = 20
    for (let t = 0; t < 3; t += DT) car.step(DT, { ...idle, brake: 1 })
    assert.ok(car.speed < -5 && car.speed > -8.1, `${car.speed}`)
    const { z } = car; for (let t = 0; t < 1; t += DT) car.step(DT, { ...idle, brake: 1 })
    assert.ok(car.z > z + 4, 'backwards is down the page')
    for (let t = 0; t < 2; t += DT) car.step(DT, { ...idle, throttle: 1 }); assert.ok(car.speed > 10)
    for (let t = 0; t < 30; t += DT) car.step(DT, idle); assert.equal(car.speed, 0, 'it rolls to a stop, and stays there')
  })
  test('it gets you away from a barrier that you have driven straight into', () => {
    for (const sheet of SHEETS) {
      const race = new Race(sheet, 'race'); race.racers.length = 1; race.time = 0
      const { you } = race, { car } = you, f = race.path.at(20); car.place(f.x, f.z, f.heading + Math.PI / 2); you.s = 20
      for (let t = 0; t < 0.4; t += DT) race.step(DT, { ...idle, throttle: 1 })
      const { x, z } = car; for (let t = 0; t < 1.5; t += DT) race.step(DT, { ...idle, brake: 1 })
      assert.ok(Math.hypot(car.x - x, car.z - z) > 2.5, `${sheet.name} ${Math.hypot(car.x - x, car.z - z)}`)
    }
  })
})

test('nobody gets stuck in a corner of the paper, whichever way they steer', () => {
  for (const [x, z] of [[5, 5], [123, 5], [5, 91], [123, 91]]) for (let yaw = 0; yaw < 6.2; yaw += 0.4) for (const steer of [-1, 0.3, 1]) {
    const race = new Race(sheetOf('teacup'), 'doodle'), { car } = race.you; car.place(x, z, yaw); car.speed = 12
    let far = 0; for (let t = 0; t < 3; t += DT) { race.step(DT, { ...idle, throttle: 1, steer }); far = Math.max(far, Math.hypot(car.x - x, car.z - z)) }
    assert.ok(far > 5, `${x},${z} pointing ${yaw.toFixed(1)}, steering ${steer}: ${far.toFixed(1)} m`)
  }
})

test('cars drive straight through each other', () => {
  const race = new Race(sheetOf('first-wash'), 'race'), alone = new Race(sheetOf('first-wash'), 'race'); alone.racers.length = 1
  for (const r of [race, alone]) { r.time = 0; r.pots.length = 0 }
  const { car } = race.you; for (const rival of race.racers.slice(1)) rival.car.place(car.x, car.z, car.yaw + 0.5)
  for (let t = 0; t < 1; t += DT) for (const r of [race, alone]) r.step(DT, { ...idle, throttle: 1 })
  assert.deepEqual([car.x, car.z, car.speed], [alone.you.car.x, alone.you.car.z, alone.you.car.speed])
})

describe('the tank', () => {
  test('drifting uses far more than rolling, it never goes below nothing, and then it draws in pencil', () => {
    const roll = new Tank(0), slide = new Tank(0)
    roll.use(50, 0); slide.use(50, 2)
    assert.ok(1 - slide.amount > 8 * (1 - roll.amount))
    slide.use(9999, 2)
    assert.equal(slide.amount, 0); assert.deepEqual([slide.left, slide.right], [PENCIL, PENCIL])
  })
  test('a refill is half a tank, and changes the colour', () => { const t = new Tank(2); t.use(9999, 2); t.refill(4); assert.equal(t.amount, 0.5); assert.equal(t.left, 4); t.refill(1); t.refill(1); assert.equal(t.amount, 1) })
})

test('coverage counts what is on top, on the road, once', () => {
  const c = new Coverage(2, (_, x) => x < 64)
  c.paint(0, 0, 10, 10, 30, 10, 2); const a = c.share(0)
  c.paint(0, 0, 10, 10, 30, 10, 2); assert.equal(c.share(0), a)
  c.paint(1, 3, 20, 10, 40, 10, 2); assert.ok(c.share(0) < a && c.share(1) > 0); assert.equal(c.colourAt(25, 10), 3); assert.equal(c.colourAt(12, 10), 0)
  assert.ok(Math.abs(c.share(0) + c.share(1) - c.painted) < 1e-9)
  const before = c.painted; c.paint(1, 3, 80, 10, 100, 10, 2); assert.equal(c.painted, before)
})

for (const sheet of SHEETS) test(`everyone finishes ${sheet.name}, and every colour in a tank came from somewhere`, () => {
  const first = run(sheet, 'race', { seed: 5 }), { you } = first, times = [you.finished]
  assert.ok(you.finished > 25 && you.finished < 110, `${you.finished} s`)
  // Let the others get home too.
  while (first.racers.some(r => r.finished === undefined) && first.time < 160) first.step(DT, idle)
  for (const r of first.racers) { assert.ok(r.finished, `${r.style.name} got to ${r.total.toFixed(0)} m of ${(first.path.length * LAPS).toFixed(0)}`); times.push(r.finished) }
  assert.ok(Math.max(...times) - Math.min(...times) < 26, `${times.map(t => t.toFixed(1))}`)
  const { shares } = first.result()
  assert.ok(shares.reduce((a, b) => a + b) <= first.coverage.painted + 1e-9 && first.coverage.painted < 1)
  for (const r of first.racers) { assert.ok(r.tank.amount >= 0 && r.tank.had.has(r.tank.colour)); assert.ok(r.id === 0 || r.tank.colour === r.own) }
  const turf = run(sheet, 'turf', { seed: 9 })
  assert.ok(turf.over && turf.time >= TURF && turf.time < TURF + 0.1)
  assert.equal(turf.you.tank.colour, turf.you.own, 'a turf war keeps to your own colour')
  assert.ok(turf.coverage.painted > 0.3, `${turf.coverage.painted}`)
})

test('drifting a lap is slower than driving it cleanly, and paints at least five times as much', () => {
  const lap = wild => {
    const race = new Race(sheetOf('first-wash'), 'race', { auto: true, seed: 3 })
    race.racers.length = 1; race.pots.length = 0
    race.you.driver.style = { name: '', pace: 1, wild, wide: 0, wander: 0 }
    while (!race.over && race.time < 200) race.step(DT, idle)
    return { time: race.you.finished, share: race.coverage.share(0) }
  }
  const clean = lap(0), slid = lap(1)
  assert.ok(slid.time > clean.time + 0.8, `${clean.time} ${slid.time}`)
  assert.ok(slid.share > 5 * clean.share && slid.share > 0.08, `${clean.share} ${slid.share}`)
})

test('the same seed is the same race', () => {
  const a = run(sheetOf('teacup'), 'race', { seed: 2, laps: 1 }), b = run(sheetOf('teacup'), 'race', { seed: 2, laps: 1 })
  assert.deepEqual(a.racers.map(r => [r.car.x, r.car.z, r.tank.amount]), b.racers.map(r => [r.car.x, r.car.z, r.tank.amount]))
})

test('three stars take first place and the most paint', () => {
  const race = new Race(sheetOf('teacup'), 'race')
  race.racers[0].total = 500; assert.equal(race.result().stars, 3, 'nobody has painted yet, so you share first place for it')
  race.coverage.paint(1, 0, 20, 48, 14, 40, 3); assert.equal(race.result().stars, 2)
  race.racers[0].total = -500; assert.equal(race.result().stars, 1)
})

test('a doodle has every pot and no end, until you say so', () => {
  const race = new Race(sheetOf('first-wash'), 'doodle')
  assert.equal(race.racers.length, 1); assert.equal(new Set(race.pots.map(p => p.kind)).size, 6)
  for (let t = 0; t < 30; t += DT) race.step(DT, { steer: Math.sin(t), throttle: 1, brake: 0, drift: true })
  assert.ok(!race.over && race.you.tank.amount === 1); race.end(); assert.ok(race.over)
})

test('each pot does what it says', () => {
  const race = new Race(sheetOf('teacup'), 'race', { seed: 1 }), { you } = race, use = kind => { you.pocket = kind; you.pocketColour = 3; race.use(you) }
  use('second'); assert.deepEqual([you.tank.left, you.tank.right], [0, 3])
  use('fat'); assert.ok(you.fat > 5)
  use('water'); assert.ok(you.water > 50)
  use('flick'); assert.ok(you.car.kick > 0)
  const marks = race.marks.length; use('splatter'); assert.ok(race.marks.slice(marks).some(m => m.kind === 'blot' && m.r > 2))
  assert.equal(you.pocket, undefined)
})

test('it says so when your colour changes, and only then', () => {
  const race = new Race(sheetOf('first-wash'), 'doodle'), { you } = race, pot = race.pots[0], take = colour => {
    Object.assign(pot, { kind: 'refill', colour, gone: 0 }); you.car.place(pot.x, pot.z, 0); race.step(DT, idle)
    return race.events.splice(0).filter(e => e.type === 'colour').map(e => e.n)
  }
  assert.deepEqual([take(4), take(4), take(1)], [[4], [], [1]])
  you.pocket = 'second'; you.pocketColour = 3; race.use(you); assert.ok(race.events.some(e => e.type === 'colour' && e.n === 3))
})

test('a painting that is kept can be gone on with', () => {
  const all = () => true, a = new Coverage(3, all), b = new Coverage(1, all)
  a.paint(0, 0, 10, 10, 30, 10, 2); a.paint(2, 5, 40, 10, 60, 10, 2); b.restore(a.colours)
  assert.equal(b.share(0), a.painted); assert.equal(b.colourAt(50, 10), 5); assert.equal(b.colourAt(20, 10), 0); assert.equal(b.colourAt(80, 80), undefined)
  b.paint(0, 2, 40, 10, 60, 10, 2); assert.equal(b.share(0), a.painted); assert.equal(b.colourAt(50, 10), 2)
})

test('the 25th painting replaces the oldest that is not pinned', () => {
  const kept = Array.from({ length: ROOM }, (_, i) => ({ id: i + 1, pinned: i < 3 }))
  assert.equal(makesWay(kept.slice(1)), undefined); assert.equal(makesWay(kept), 4)
  assert.equal(makesWay(kept.map(k => ({ ...k, pinned: true }))), null)
})

test('the smaller pictures slide to where the paint is, and stay on the paper', () => {
  for (const crop of ['square', 'tall']) for (const at of [0, 60, 127]) {
    const owner = new Uint8Array(Coverage.cols * Coverage.rows)
    for (let j = 0; j < Coverage.rows; j++) owner[j * Coverage.cols + at * 2] = 1
    const { x, z, w, h } = frame(crop, owner)
    assert.ok(x >= 4 && z >= 4 && x + w <= 124.5 && z + h <= 92, `${crop} ${x} ${w}`)
    if (at === 60) assert.ok(x <= 60 && x + w >= 60, `${crop} has the paint in it`)
  }
})
