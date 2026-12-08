import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { db } from '../src/db/schema'
import { clampStep, STEPS } from '../src/onboarding/Onboarding'
import { LOCAL_SETTING_KEYS, setSetting } from '../src/settings/settings'
import { backupJson } from '../src/vocab/export'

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

  it('is set up per device: its progress never goes into a backup', async () => {
    expect(LOCAL_SETTING_KEYS.has('onboardingDone')).toBe(true)
    expect(LOCAL_SETTING_KEYS.has('onboardingStep')).toBe(true)
    await db.settings.clear()
    await setSetting('onboardingDone', true)
    await setSetting('onboardingStep', 3)
    await setSetting('newCardsPerDay', 7)
    const keys = (JSON.parse(await backupJson()) as { settings: { key: string }[] }).settings.map(s => s.key)
    expect(keys).toEqual(['newCardsPerDay'])
  })
})
