import { describe, expect, it } from 'vitest'
import { clampStep, STEPS } from '../src/onboarding/Onboarding'

describe('setup assistant', () => {
  it('keeps a stored step inside the assistant', () => {
    expect(clampStep(2)).toBe(2)
    expect(clampStep(-1)).toBe(0)
    expect(clampStep(99)).toBe(STEPS.length - 1)
    expect(clampStep(1.6)).toBe(2)
    expect(clampStep(undefined)).toBe(0)
    expect(clampStep('3')).toBe(0)
    expect(clampStep(Number.NaN)).toBe(0)
  })
})
