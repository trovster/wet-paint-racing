/** What the portfolio needs to know about a painting to choose which to keep. */
export interface Kept { id: number; pinned: boolean }
export const ROOM = 24

/** Which painting makes way for a new one: the oldest that isn't pinned. Undefined if there's still room, or null if every one is pinned. */
export function makesWay(kept: readonly Kept[]): number | undefined | null {
  if (kept.length < ROOM) return
  const loose = kept.filter(k => !k.pinned)
  return loose.length ? Math.min(...loose.map(k => k.id)) : null
}
