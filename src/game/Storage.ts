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
export interface Painting extends Kept { sheet: SheetId; mode: Mode; /** When it was finished (ms). */ date: number; time?: number; stars: number; picture: Blob }
const STORE = 'paintings'
/** How a painting is stored: Safari won't keep a Blob in a private window, but it does keep bytes. */
type Stored = Omit<Painting, 'picture'> & { bytes: ArrayBuffer }
const wait = <T>(r: IDBRequest<T>) => new Promise<T>((yes, no) => { r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error) })
let opened: Promise<IDBDatabase> | undefined
function open() {
  return opened ??= new Promise<IDBDatabase>((yes, no) => {
    const r = indexedDB.open(NS, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true })
    r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error)
  }).catch(error => { opened = undefined; throw error })
}
const store = async (mode: IDBTransactionMode) => (await open()).transaction(STORE, mode).objectStore(STORE)
/** Newest first. */
export const paintings = async () => (await wait<Stored[]>((await store('readonly')).getAll())).reverse().map(({ bytes, ...rest }): Painting => ({ ...rest, picture: new Blob([bytes], { type: 'image/jpeg' }) }))
/** Keeps a new painting, and returns its number, or null if all the others are pinned. */
export async function keep({ picture, ...rest }: Omit<Painting, 'id' | 'pinned'>) {
  const bytes = await picture.arrayBuffer(), s = await store('readwrite'), kept = await wait<Stored[]>(s.getAll()), out = makesWay(kept)
  if (out === null) return null
  if (out !== undefined) await wait(s.delete(out))
  return await wait(s.add({ ...rest, bytes, pinned: false })) as number
}
/** Changes something about a painting that's already kept. */
export async function change(id: number, { picture, ...now }: Partial<Painting>) {
  const bytes = await picture?.arrayBuffer(), s = await store('readwrite'), was = await wait<Stored | undefined>(s.get(id))
  if (was) await wait(s.put({ ...was, ...now, ...bytes && { bytes }, id }))
}
