import { describe, expect, it } from 'vitest'
import { translatedForm } from '../src/vocab/forms'

const grab = { lemma: 'grab', translation: 'schnappte' }

describe('translatedForm', () => {
  it('finds the form from the text whose sentence translation the word took', () => {
    expect(translatedForm(grab, [{ surface: 'Grabbed', translation: 'schnappte' }])).toBe('grabbed')
  })

  it('keeps the case of a capitalized lemma', () => {
    expect(translatedForm({ lemma: 'Londoner', translation: 'Londoner' }, [{ surface: 'Londoners', translation: 'Londoner' }])).toBe(
      'Londoners',
    )
  })

  it('stays with the lemma when the translation is the lemma’s, typed, from the dictionary or empty', () => {
    // a context with the lemma itself has the same translation
    expect(
      translatedForm({ lemma: 'grab', translation: 'packen' }, [
        { surface: 'grabbed', translation: 'packen' },
        { surface: 'grab', translation: 'packen' },
      ]),
    ).toBeUndefined()
    // typed by the user or a dictionary sense: no context has it
    expect(translatedForm({ lemma: 'grab', translation: 'schnappen' }, [{ surface: 'grabbed', translation: 'schnappte' }])).toBeUndefined()
    // DeepL still pending: neither has a translation
    expect(translatedForm({ lemma: 'grab', translation: '' }, [{ surface: 'grabbed' }])).toBeUndefined()
    expect(translatedForm(grab, [])).toBeUndefined()
  })
})
