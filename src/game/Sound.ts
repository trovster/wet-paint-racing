import { CAR } from '../sim/Car.ts'
import { clamp, lerp } from '../sim/Noise.ts'

const LOUD = 0.9
const between = (a: number, b: number) => a + Math.random() * (b - a)
/** A note for each pigment. They sound well in any mixture, so sliding through three colours plays a chord. */
const NOTES = [440, 369.99, 493.88, 329.63, 293.66, 220]
interface Burst { level: number; long: number; from: number; to?: number; q?: number; after?: number; attack?: number }
/** What can be heard now. */
export interface Heard { speed: number; slide: number; /** Driving through paint that's down already. */ wet: boolean; dark: boolean; /** Pigments under the tyres. */ colours: readonly number[] }

/** A small electric car on wet paper, all synthesised. There are no recordings to download. */
export class Sound {
  private ctx: AudioContext
  private master: GainNode
  private noise: AudioBuffer
  private whirr: { gain: GainNode; tones: OscillatorNode[] }
  private tyres: { gain: GainNode; filter: BiquadFilterNode }
  private brush: { gain: GainNode; filter: BiquadFilterNode }
  private notes: GainNode[]

  /** Create this inside the first press: iOS only lets sound start from a touch. */
  constructor(muted: boolean) {
    const ctx = this.ctx = new AudioContext()
    this.master = ctx.createGain(); this.master.gain.value = muted ? 0 : LOUD
    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -12; limit.ratio.value = 6
    this.master.connect(limit).connect(ctx.destination)
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
    const data = this.noise.getChannelData(0), fade = Math.floor(ctx.sampleRate / 4)
    let last = 0
    for (let i = 0; i < data.length; i++) { const w = Math.random() * 2 - 1; last = last * 0.86 + w * 0.32; data[i] = last * 0.75 + w * 0.12 }
    for (let i = 0; i < fade; i++) data[data.length - fade + i] = lerp(data[data.length - fade + i]!, data[i]!, i / fade)

    const gain = (to: AudioNode = this.master) => { const g = ctx.createGain(); g.gain.value = 0; g.connect(to); return g }
    const tone = (type: OscillatorType, f: number, to: AudioNode) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(); return o }
    const hiss = (type: BiquadFilterType, f: number, q: number) => { const s = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), g = gain(); s.buffer = this.noise; s.loop = true; filter.type = type; filter.frequency.value = f; filter.Q.value = q; s.connect(filter).connect(g); s.start(0, Math.random() * 2); return { gain: g, filter } }
    const w = gain(), soft = ctx.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 900; soft.connect(w)
    this.whirr = { gain: w, tones: [tone('triangle', 90, soft), tone('sawtooth', 181, soft), tone('sine', 270, soft)] }
    this.tyres = hiss('bandpass', 700, 0.7); this.brush = hiss('bandpass', 2600, 0.9)
    this.notes = NOTES.map(f => { const g = gain(); tone('sine', f, g); tone('triangle', f * 2.003, gain(g)); return g })
  }
  setMuted(muted: boolean) { this.master.gain.setTargetAtTime(muted ? 0 : LOUD, this.ctx.currentTime, 0.05) }
  /** Stops the clock too, so nothing piles up while the page is hidden or the game is paused. */
  setActive(active: boolean) { void (active ? this.ctx.resume() : this.ctx.suspend()).catch(() => {}) }

  /** Call every frame, with nothing for silence. */
  update(heard?: Heard) {
    const t = this.ctx.currentTime, to = (p: AudioParam, v: number, slow = 0.06) => p.setTargetAtTime(v, t, slow), speed = clamp((heard?.speed ?? 0) / CAR.top, 0, 1.3), slide = heard?.slide ?? 0
    to(this.whirr.gain.gain, heard ? 0.018 + 0.045 * speed : 0)
    this.whirr.tones.forEach((o, i) => to(o.frequency, (88 + 210 * speed) * [1, 2.01, 3][i]!))
    to(this.tyres.gain.gain, heard ? speed * (heard.wet ? 0.2 : 0.05) : 0); to(this.tyres.filter.frequency, 420 + 700 * speed)
    // Dark paper is rougher, so the brush scratches lower.
    to(this.brush.gain.gain, slide * 0.3 * clamp(speed * 1.6) * between(0.75, 1), 0.03); to(this.brush.filter.frequency, (heard?.dark ? 1500 : 2500) * (0.75 + 0.5 * speed) * between(0.9, 1.1), 0.05)
    this.notes.forEach((g, i) => to(g.gain, slide > 0.3 && heard!.colours.includes(i) ? 0.055 : 0, slide > 0.3 && heard!.colours.includes(i) ? 0.12 : 0.5))
  }

  private burst({ level, long, from, to = from, q = 0.8, after = 0, attack = 0.005 }: Burst) {
    const { ctx } = this, t = ctx.currentTime + after, source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain()
    source.buffer = this.noise; filter.type = 'bandpass'; filter.Q.value = q
    filter.frequency.setValueAtTime(from, t); filter.frequency.exponentialRampToValueAtTime(to, t + long)
    gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(level, t + attack); gain.gain.exponentialRampToValueAtTime(0.0008, t + long)
    source.connect(filter).connect(gain).connect(this.master)
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect() }
    source.start(t, Math.random() * 2); source.stop(t + long + 0.02)
  }
  private tone(from: number, to: number, long: number, level: number, after = 0, type: OscillatorType = 'sine') {
    const { ctx } = this, t = ctx.currentTime + after, osc = ctx.createOscillator(), gain = ctx.createGain()
    osc.type = type; osc.frequency.setValueAtTime(from, t); osc.frequency.exponentialRampToValueAtTime(to, t + long)
    gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(level, t + 0.006); gain.gain.exponentialRampToValueAtTime(0.0008, t + long)
    osc.connect(gain).connect(this.master)
    osc.onended = () => { osc.disconnect(); gain.disconnect() }
    osc.start(t); osc.stop(t + long + 0.02)
  }

  tap() { this.burst({ level: 0.16, long: 0.05, from: 2400, to: 1500 }) }
  count(go: boolean) { this.tone(go ? 587 : 294, go ? 590 : 294, go ? 0.5 : 0.22, 0.2); this.tone(go ? 880 : 440, go ? 882 : 440, go ? 0.4 : 0.14, 0.07) }
  /** A drop into a pan of paint. */
  plop(colour: number) { const f = NOTES[colour]!; this.tone(f * 0.7, f * 1.9, 0.1, 0.24); this.tone(f * 2, f * 2.02, 0.4, 0.1, 0.07); this.burst({ level: 0.2, long: 0.12, from: 700, to: 1700, q: 1.6, after: 0.03 }) }
  use(colour: number) { this.burst({ level: 0.35, long: 0.32, from: 500, to: 2600, attack: 0.04 }); this.tone(NOTES[colour]!, NOTES[colour]! * 1.5, 0.3, 0.12) }
  /** Wet paint against a wall. `hard` is from 0 to 1. */
  slap(hard: number, near = 1) { const l = near * lerp(0.3, 0.9, hard); this.burst({ level: l * 0.7, long: 0.09, from: 900, to: 380, attack: 0.002 }); this.tone(150, 62, 0.12, l * 0.35); for (let i = 0; i < 4; i++) this.burst({ level: l * 0.16, long: 0.05, from: between(900, 2600), q: 2.4, after: between(0.06, 0.34) }) }
  kick() { this.burst({ level: 0.24, long: 0.4, from: 700, to: 3000, attack: 0.05 }) }
  lap() { [0, 3, 2].forEach((n, i) => this.tone(NOTES[n]!, NOTES[n]!, 0.35, 0.11, i * 0.09)) }
  /** The end: a chord for each star. */
  end(stars: number) { [4, 3, 1, 0, 2].slice(0, 2 + stars).forEach((n, i) => { this.tone(NOTES[n]!, NOTES[n]!, 1.5, 0.13, i * 0.13); this.tone(NOTES[n]! * 2, NOTES[n]! * 2, 0.8, 0.035, i * 0.13) }) }
  dispose() { void this.ctx.close() }
}
