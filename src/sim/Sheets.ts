import { Path, SHEET } from './Path.ts'
import type { Point } from './Path.ts'

export type SheetId = 'first-wash' | 'teacup' | 'figure-of-ate' | 'greenhouse' | 'harbour' | 'ink-well' | 'big-top' | 'blank-page'
export interface Sheet {
  id: SheetId
  name: string
  /** One line about what's different here. */
  about: string
  /** The colour of the wash round the road. */
  wash: string
  points: readonly Point[]
  /** How many times the road crosses itself. */
  crossings?: number
  /** Dark paper, painted with gouache: it covers what's below, instead of staining it. */
  dark?: boolean
  /** Puddles of clean water, as shares of a lap. Whatever drives through carries the water on. */
  puddles?: readonly number[]
  /** No road and no barriers: only gates, as many as there are points. */
  gates?: boolean
}

const round = (n: number, f: (t: number) => Point) => Array.from({ length: n }, (_, i) => f(i / n))
const arc = (cx: number, cz: number, r: number, from: number, to: number, n: number) =>
  Array.from({ length: n }, (_, i): Point => { const a = (from + (to - from) * i / (n - 1)) * Math.PI / 180; return [cx + Math.cos(a) * r, cz + Math.sin(a) * r] })

/** One arm of the spiral on Big Top, from the outside in. The other is the same arm turned half way round. */
const ARM: Point[] = [[2, -35], [-21, -27], [-31, -4], [-22, 18], [-2, 24], [15, 15], [18, 2], [13, -8], [5, -9]]
const TOP = [45, 48] as const

export const SHEETS: readonly Sheet[] = [
  { id: 'first-wash', name: 'First Wash', about: 'Wide corners and plenty of room', wash: '#a9b8a0', points: [[32, 81], [15, 64], [15, 35], [33, 16], [58, 24], [82, 15], [108, 21], [114, 46], [106, 73], [82, 81], [58, 74]] },
  { id: 'teacup', name: 'Teacup', about: 'One long bend round the cup', wash: '#bf9f78', points: [...arc(47, 48, 33, 40, 320, 11), [94, 20], [113, 32], [115, 48], [113, 64], [94, 76]] },
  { id: 'figure-of-ate', name: 'Figure of Ate', about: 'Colours meet at the crossing', wash: '#dcbcae', crossings: 1, points: round(16, t => [64 + 49 * Math.sin(t * 2 * Math.PI), 48 + 33 * Math.sin(t * 4 * Math.PI)]) },
  { id: 'greenhouse', name: 'Greenhouse', about: 'Tight, twisty and leafy', wash: '#b3bcb4', points: [[13, 62], [12.5, 42], ...arc(23, 23, 10, 180, 360, 5), ...arc(43, 49, 10, 180, 0, 5), ...arc(63, 23, 10, 180, 360, 5), ...arc(83, 49, 10, 180, 0, 5), ...arc(104, 24, 11, 180, 360, 5), [115.5, 43], [115, 62], [102, 79], [64, 78], [27, 80]] },
  { id: 'harbour', name: 'Harbour', about: 'Puddles that make paint run', wash: '#9cbac5', puddles: [0.17, 0.46, 0.74], points: [[14, 66], [16, 36], [34, 17], [56, 16], [67, 29], [58, 45], [66, 59], [83, 54], [87, 33], [95, 19], [108, 18], [115, 32], [113, 64], [96, 81], [62, 78], [34, 83]] },
  { id: 'ink-well', name: 'Ink Well', about: 'Pale gouache on dark paper', wash: '#1a2436', dark: true, points: [[12, 48], [17, 22], [37, 13], [52, 23], [64, 30], [76, 23], [91, 13], [111, 22], [116, 48], [108, 74], [89, 82], [76, 72], [64, 65], [52, 72], [39, 82], [20, 74]] },
  { id: 'big-top', name: 'Big Top', about: 'Round and round into the spiral', wash: '#dcc284', points: [...ARM.map(([x, z]): Point => [TOP[0] + x, TOP[1] + z]), [TOP[0], TOP[1]], ...ARM.slice(2).reverse().map(([x, z]): Point => [TOP[0] - x, TOP[1] - z]), [84, 72], [98, 80], [111, 70], [116, 46], [106, 23], [80, 13]] },
  { id: 'blank-page', name: 'Blank Page', about: 'No road. Find the gates, draw your own', wash: '#f0e8d2', gates: true, points: [[22, 70], [18, 36], [42, 17], [64, 40], [88, 18], [112, 38], [102, 74], [62, 79]] },
]
export const sheetOf = (id: string | null) => SHEETS.find(s => s.id === id)

const paths = new Map<SheetId, Path>()
/** The road on a sheet, worked out once. */
export function pathOf(sheet: Sheet) {
  let path = paths.get(sheet.id)
  if (!path) paths.set(sheet.id, path = new Path(sheet.points))
  return path
}

/** Squares in a metre, for `fieldOf`. */
export const FINE = 2
const fields = new Map<SheetId, Float32Array>()
/** How far every half-metre square of a sheet is from the middle of the road (m), row by row. It's slow, so it's worked out once. */
export function fieldOf(sheet: Sheet) {
  let field = fields.get(sheet.id)
  if (!field) {
    const path = pathOf(sheet), cols = SHEET.w * FINE
    fields.set(sheet.id, field = Float32Array.from({ length: cols * SHEET.h * FINE }, (_, i) => path.distance((i % cols + 0.5) / FINE, (Math.floor(i / cols) + 0.5) / FINE)))
  }
  return field
}
