import { makesWay } from '../sim/Folio.ts'
import type { Kept } from '../sim/Folio.ts'
import type { Mode } from '../sim/Race.ts'
import type { SheetId } from '../sim/Sheets.ts'

const NS = 'wpr'
function read<T>(key: string, fallback: T, valid: (v: T) => boolean): T {
  try {
    const v = localStorage.getItem(`${NS}:${key}`), value = v === null ? fallback : JSON.parse(v) as T
    return valid(value) ? value : fallback
  } catch { return fallback }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(`${NS}:${key}`, JSON.stringify(value)) } catch { /* private mode or full: nothing to save to */ }
}
export interface Best { stars: number; paint: number; time?: number }
export const loadBest = (mode: Mode, sheet: SheetId) => read<Best | null>(`best:${mode}:${sheet}`, null, v => v === null || [v?.stars, v?.paint].every(Number.isFinite) && (v.time === undefined || Number.isFinite(v.time)))
/** Keeps the best of each, whichever race it was in. Returns whether the time was a record. */
export function saveBest(mode: Mode, sheet: SheetId, { stars, paint, time }: Best) {
  const old = loadBest(mode, sheet)
  write(`best:${mode}:${sheet}`, { stars: Math.max(old?.stars ?? 0, stars), paint: Math.max(old?.paint ?? 0, paint), time: time === undefined ? old?.time : Math.min(old?.time ?? Infinity, time) })
  return old?.time !== undefined && time !== undefined && time < old.time
}
export const loadMuted = () => read('muted', false, v => typeof v === 'boolean')
export const saveMuted = (on: boolean) => write('muted', on)
export const loadLast = () => read<{ mode: string; sheet: string }>('last', { mode: 'race', sheet: 'first-wash' }, v => typeof v?.mode === 'string' && typeof v.sheet === 'string')
export const saveLast = (mode: Mode, sheet: SheetId) => write('last', { mode, sheet })
/** How many races have been driven, so that the hints can stop. */
export const loadRaces = () => read('races', 0, v => Number.isInteger(v))
export const saveRaces = (n: number) => write('races', n)

// Your paintings ------------------------------------------------------------------------------------------------------------------------

/** A finished painting. The pictures are too big for localStorage, so they're in IndexedDB. */
export interface Painting extends Kept {
  sheet: SheetId; mode: Mode; /** When it was finished (ms). */ date: number; time?: number; stars: number; picture: Blob
  /** What you've called it, if you have. */
  name?: string
  /** The name and date aren't written on the picture yet, because the name can still change. */
  bare?: boolean
  /** Its paint was kept too, so you can go on with it. */
  more?: boolean
}
/** The paint itself, and whose it is, square by square. These are a few megabytes each, so they're apart from the pictures and only read when they're needed. */
export interface Layer { paint: ArrayBuffer; colours: Uint8Array }
const STORE = 'paintings', LAYERS = 'layers'
/** How a painting is stored: Safari won't keep a Blob in a private window, but it does keep bytes. */
type Stored = Omit<Painting, 'picture' | 'more'> & { bytes: ArrayBuffer }
const wait = <T>(r: IDBRequest<T>) => new Promise<T>((yes, no) => { r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error) })
let opened: Promise<IDBDatabase> | undefined
function open() {
  return opened ??= new Promise<IDBDatabase>((yes, no) => {
    const r = indexedDB.open(NS, 2)
    r.onupgradeneeded = ({ oldVersion }) => { if (!oldVersion) r.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true }); r.result.createObjectStore(LAYERS) }
    // An older version of the game in another tab holds this up, and a newer one shouldn't have to wait for us.
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); opened = undefined }; yes(r.result) }; r.onerror = () => no(r.error); r.onblocked = () => no(new Error('Open in another tab'))
  }).catch(error => { opened = undefined; throw error })
}
const store = async (mode: IDBTransactionMode, name = STORE) => (await open()).transaction(name, mode).objectStore(name)
/** Newest first. */
export async function paintings() {
  const all = await wait<Stored[]>((await store('readonly')).getAll()), more = new Set(await wait((await store('readonly', LAYERS)).getAllKeys()))
  return all.reverse().map(({ bytes, ...rest }): Painting => ({ ...rest, more: more.has(rest.id), picture: new Blob([bytes], { type: 'image/jpeg' }) }))
}
export const layerOf = async (id: number) => wait<Layer | undefined>((await store('readonly', LAYERS)).get(id))
/** Without room for the paint, there's still the picture. */
async function keepLayer(id: number, layer?: Layer) { try { const s = await store('readwrite', LAYERS); await (layer ? wait(s.put(layer, id)) : wait(s.delete(id))) } catch { /* it can't be gone on with, then */ } }
/** Keeps a new painting, and returns its number, or null if all the others are pinned. */
export async function keep({ picture, ...rest }: Omit<Painting, 'id' | 'pinned' | 'more'>, layer?: Layer) {
  const bytes = await picture.arrayBuffer(), s = await store('readwrite'), kept = await wait<Stored[]>(s.getAll()), out = makesWay(kept)
  if (out === null) return null
  if (out !== undefined) await wait(s.delete(out))
  const id = await wait(s.add({ ...rest, bytes, pinned: false })) as number
  if (out !== undefined) await keepLayer(out)
  if (layer) await keepLayer(id, layer)
  return id
}
/** Changes something about a painting that's already kept. Returns whether it's still there. */
export async function change(id: number, { picture, ...now }: Partial<Painting>, layer?: Layer) {
  const bytes = await picture?.arrayBuffer(), s = await store('readwrite'), was = await wait<Stored | undefined>(s.get(id))
  if (!was) return false
  await wait(s.put({ ...was, ...now, ...bytes && { bytes }, id }))
  if (layer) await keepLayer(id, layer)
  return true
}
