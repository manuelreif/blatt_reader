import { describe, expect, it } from 'vitest'
import { href, parseHash } from '../src/router'

describe('router', () => {
  it('round-trips the quiz of one book', () => {
    expect(parseHash('#/quiz')).toEqual({ name: 'quiz', bookId: undefined })
    expect(href({ name: 'quiz' })).toBe('#/quiz')
    const route = { name: 'quiz' as const, bookId: 'a/b 1' }
    expect(href(route)).toBe('#/quiz/a%2Fb%201')
    expect(parseHash(href(route))).toEqual(route)
  })

  it('round-trips a section of the settings', () => {
    expect(parseHash('#/settings')).toEqual({ name: 'settings' })
    expect(href({ name: 'settings' })).toBe('#/settings')
    expect(href({ name: 'settings', section: 'deepl' })).toBe('#/settings/deepl')
    expect(parseHash('#/settings/deepl')).toEqual({ name: 'settings', section: 'deepl' })
  })

  it('has a route for the setup assistant', () => {
    expect(href({ name: 'setup' })).toBe('#/setup')
    expect(parseHash('#/setup')).toEqual({ name: 'setup' })
  })
})
