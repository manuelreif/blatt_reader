/** Pure logic of the tile quiz (TileQuiz.tsx), testable without a DOM. */

export interface Point {
  x: number
  y: number
}

/** "Kenn ich" or "Kenn ich nicht" */
export type Zone = 'known' | 'unknown'

/** How far a press may move before it drags the tile instead of flipping it. */
export const DRAG_SLOP = 8

/** Drops a little above the zone bar still count (a fingertip covers more than the pointer). */
export const ZONE_TOLERANCE = 16

/**
 * Tap or drag of one tile. `move` gives the tile's offset once the press moved `slop` px,
 * `up` tells whether it was a tap (flip) or a drag (drop where the pointer is).
 */
export function createTileDrag(slop = DRAG_SLOP) {
  let start: Point | null = null
  let dragging = false
  const offset = (p: Point) => ({ dx: p.x - start!.x, dy: p.y - start!.y })
  return {
    down(p: Point) {
      start = p
      dragging = false
    },
    /** The tile's offset while dragging, null while it is still a tap or nothing is pressed. */
    move(p: Point): { dx: number; dy: number } | null {
      if (!start) return null
      const o = offset(p)
      if (!dragging && Math.hypot(o.dx, o.dy) < slop) return null
      dragging = true
      return o
    },
    /** null if nothing was pressed; a release far away without moves in between is a drag too. */
    up(p: Point): 'tap' | 'drag' | null {
      if (!start) return null
      const o = offset(p)
      const result = dragging || Math.hypot(o.dx, o.dy) >= slop ? 'drag' : 'tap'
      start = null
      dragging = false
      return result
    },
    cancel() {
      start = null
      dragging = false
    },
    get dragging() {
      return dragging
    },
  }
}

/**
 * The zone a tile is dropped on: everything from the top of the zone bar down counts, the left
 * half as "Kenn ich nicht", the right half as "Kenn ich"; above the bar, none.
 */
export function zoneAt(p: Point, bar: { top: number; left: number; right: number }): Zone | null {
  if (p.y < bar.top - ZONE_TOLERANCE) return null
  return p.x < (bar.left + bar.right) / 2 ? 'unknown' : 'known'
}

/** Tiles per round: as many as fit without scrolling (2 × 4 on a phone, 4 × 3 wider). */
export function roundSize(width: number): number {
  return width <= 600 ? 8 : 12
}

/**
 * The next round: the words not known in the last one plus fresh ones, at most `size`, in random
 * order so that a word's place says nothing about it.
 */
export function nextRound<T>(carried: T[], fresh: T[], size: number, random = Math.random): T[] {
  const out = [...carried, ...fresh].slice(0, size)
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}
