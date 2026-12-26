import type { PotKind } from '../sim/Race.ts'

/** One picture for each pot, 24 × 24, used on the paper and on the button. Colour is never the only way to tell them apart. */
export const ICONS: Record<PotKind, { d: string; /** Drawn as a line, not filled in. */ line?: boolean }> = {
  refill: { d: 'M12 2.5C8.4 8 5.8 11.2 5.8 14.8a6.2 6.2 0 0 0 12.4 0c0-3.6-2.6-6.8-6.2-12.3z' },
  second: { d: 'M10.8 3.6v16.8a8.4 8.4 0 0 1 0-16.8zM13.2 3.6v16.8a8.4 8.4 0 0 0 0-16.8z' },
  fat: { d: 'M10 2.5h4v6h4.5a2 2 0 0 1 2 2V13h-17v-2.5a2 2 0 0 1 2-2H10zM3.5 14.6h17v5.9l-2.8-1.6-2.9 2.6-2.8-2.2-3 2.2-2.6-2.4-2.9 1.4z' },
  water: { d: 'M2.5 7.5q2.4-3 4.75 0t4.75 0 4.75 0 4.75 0M2.5 12.5q2.4-3 4.75 0t4.75 0 4.75 0 4.75 0M2.5 17.5q2.4-3 4.75 0t4.75 0 4.75 0 4.75 0', line: true },
  splatter: { d: 'M12 6.4c2 0 2.3 1.6 3.9 2.2s3 1.2 2.9 3.2-1.9 2.2-2.7 3.7-1.3 2.7-3.5 2.6-2.5-1.9-4-2.5S5.4 14 5.5 12s1.9-2.1 2.7-3.3 1.8-2.3 3.8-2.3zM4.6 4.2a1.7 1.7 0 1 1 0 .1zM17.6 3.6a1.3 1.3 0 1 1 0 .1zM18.6 19a1.7 1.7 0 1 1 0 .1zM5 19.6a1.2 1.2 0 1 1 0 .1z' },
  flick: { d: 'M5.5 20l6.5-6.5 6.5 6.5M5.5 11.5L12 5l6.5 6.5', line: true },
}
export const drawIcon = (kind: PotKind) => { const { d, line } = ICONS[kind]; return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" ${line ? 'fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"' : 'fill="currentColor"'}/></svg>` }
