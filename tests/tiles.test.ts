import { describe, expect, it } from 'vitest'
import { createTileDrag, DRAG_SLOP, nextRound, roundSize, ZONE_TOLERANCE, zoneAt } from '../src/quiz/tiles'

describe('tile drag', () => {
  it('is a tap while the press moves less than the slop', () => {
    const d = createTileDrag()
    d.down({ x: 100, y: 100 })
    expect(d.move({ x: 103, y: 104 })).toBeNull()
    expect(d.dragging).toBe(false)
    expect(d.up({ x: 103, y: 104 })).toBe('tap')
  })

  it('drags from the slop on and keeps dragging when the finger comes back', () => {
    const d = createTileDrag()
    d.down({ x: 100, y: 100 })
    expect(d.move({ x: 100, y: 100 + DRAG_SLOP })).toEqual({ dx: 0, dy: DRAG_SLOP })
    expect(d.move({ x: 101, y: 101 })).toEqual({ dx: 1, dy: 1 })
    expect(d.up({ x: 101, y: 101 })).toBe('drag')
  })

  it('counts a release far away without moves as a drag', () => {
    const d = createTileDrag()
    d.down({ x: 0, y: 0 })
    expect(d.up({ x: 0, y: 300 })).toBe('drag')
  })

  it('forgets the press after release or cancel', () => {
    const d = createTileDrag()
    expect(d.up({ x: 0, y: 0 })).toBeNull()
    d.down({ x: 0, y: 0 })
    d.move({ x: 50, y: 50 })
    d.cancel()
    expect(d.dragging).toBe(false)
    expect(d.move({ x: 60, y: 60 })).toBeNull()
    expect(d.up({ x: 60, y: 60 })).toBeNull()
  })
})

describe('drop zones', () => {
  const bar = { top: 500, left: 0, right: 400 }

  it('splits the bar into "Kenn ich nicht" on the left and "Kenn ich" on the right', () => {
    expect(zoneAt({ x: 10, y: 520 }, bar)).toBe('unknown')
    expect(zoneAt({ x: 199, y: 520 }, bar)).toBe('unknown')
    expect(zoneAt({ x: 200, y: 520 }, bar)).toBe('known')
    expect(zoneAt({ x: 390, y: 700 }, bar)).toBe('known')
  })

  it('counts a drop a little above the bar, not one on the tiles', () => {
    expect(zoneAt({ x: 300, y: 500 - ZONE_TOLERANCE }, bar)).toBe('known')
    expect(zoneAt({ x: 300, y: 500 - ZONE_TOLERANCE - 1 }, bar)).toBeNull()
  })
})

describe('rounds', () => {
  it('fits 8 tiles on a phone and 12 on wider screens', () => {
    expect(roundSize(400)).toBe(8)
    expect(roundSize(600)).toBe(8)
    expect(roundSize(601)).toBe(12)
  })

  it('keeps the words not known and fills up with fresh ones, shuffled', () => {
    const round = nextRound(['x', 'y'], ['a', 'b', 'c', 'd', 'e', 'f', 'g'], 8, () => 0)
    expect(round).toHaveLength(8)
    expect(round).toEqual(expect.arrayContaining(['x', 'y']))
    expect(round).not.toEqual(['x', 'y', 'a', 'b', 'c', 'd', 'e', 'f'])
    expect(nextRound([], [], 8)).toEqual([])
    expect(nextRound(['x'], [], 8)).toEqual(['x'])
  })
})
