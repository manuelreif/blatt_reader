import { describe, expect, it } from 'vitest'
import { parseNumberSetting } from '../src/settings/fields'

describe('parseNumberSetting', () => {
  it('is no value while the field is empty or no number yet', () => {
    expect(parseNumberSetting('', 0, 200)).toBeUndefined()
    expect(parseNumberSetting('  ', 0, 200)).toBeUndefined()
    expect(parseNumberSetting('-', 0, 200)).toBeUndefined()
    expect(parseNumberSetting('abc', 0, 200)).toBeUndefined()
  })

  it('clamps to the range and rounds to whole numbers', () => {
    expect(parseNumberSetting('35', 0, 200)).toBe(35)
    expect(parseNumberSetting('999', 0, 200)).toBe(200)
    expect(parseNumberSetting('3', 5, 200)).toBe(5)
    expect(parseNumberSetting('-4', 0, 200)).toBe(0)
    expect(parseNumberSetting('12.6', 0, 200)).toBe(13)
    expect(parseNumberSetting('0', 0, 200)).toBe(0)
  })
})
