import { describe, expect, it } from 'vitest'
import { summarizeReviews } from '../src/quiz/stats'

describe('summarizeReviews', () => {
  it('is empty without answers', () => {
    expect(summarizeReviews([])).toEqual({ total: 0, correct: 0, wrong: 0, days: 0, lastAt: undefined })
  })

  it('counts "Falsch" as wrong and every other rating as correct', () => {
    const at = new Date(2026, 10, 28, 12).getTime()
    const s = summarizeReviews([1, 2, 3, 4, 1].map((rating, i) => ({ rating, reviewedAt: at + i })))
    expect(s).toMatchObject({ total: 5, correct: 3, wrong: 2, days: 1, lastAt: at + 4 })
  })

  it('counts local calendar days, not 24-hour spans', () => {
    const logs = [new Date(2026, 10, 27, 23, 59), new Date(2026, 10, 28, 0, 1), new Date(2026, 10, 28, 22), new Date(2026, 11, 2, 8)].map(d => ({
      rating: 3,
      reviewedAt: d.getTime(),
    }))
    expect(summarizeReviews(logs).days).toBe(3)
  })
})
