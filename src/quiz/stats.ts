import { Rating } from 'ts-fsrs'
import type { ReviewLogRow } from '../db/schema'

/** How often a word was asked in the quiz, over all its card types. */
export interface TermStats {
  total: number
  correct: number
  /** answered "Falsch" (Rating.Again) */
  wrong: number
  /** distinct local calendar days with at least one answer */
  days: number
  lastAt?: number
}

function localDay(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}

export function summarizeReviews(logs: Pick<ReviewLogRow, 'rating' | 'reviewedAt'>[]): TermStats {
  const days = new Set<string>()
  let wrong = 0
  let lastAt: number | undefined
  for (const l of logs) {
    if (l.rating === Rating.Again) wrong++
    days.add(localDay(l.reviewedAt))
    if (lastAt === undefined || l.reviewedAt > lastAt) lastAt = l.reviewedAt
  }
  return { total: logs.length, correct: logs.length - wrong, wrong, days: days.size, lastAt }
}
