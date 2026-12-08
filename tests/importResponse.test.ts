import { describe, expect, it } from 'vitest'
import { extractJson, ParseError, parseEnrichResponse } from '../src/enrich/importResponse'
import { buildEnrichPrompt, buildFixPrompt } from '../src/enrich/templates'

const item = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  translation_de: 'Schätzer',
  explanation_de: 'Eine Funktion der Stichprobe.',
  examples_en: ['This estimator is unbiased.', 'Pick the estimator with the least variance.', 'The estimator converges.'],
  ipa: '/ˈɛstɪmeɪtə/',
  mnemonic_de: '',
  confusables: ['estimate'],
  ...extra,
})

describe('extractJson', () => {
  it('reads a ```json block with text around it', () => {
    const text = 'Gern! Hier:\n```json\n[{"a":1}]\n```\nViel Erfolg!'
    expect(extractJson(text)).toEqual({ value: [{ a: 1 }], truncated: false })
  })
  it('reads bare JSON followed by a remark', () => {
    expect(extractJson('[{"a":1}] Hoffe, das hilft.').value).toEqual([{ a: 1 }])
  })
  it('repairs an answer that was cut off', () => {
    const r = extractJson('```json\n[{"a":1},{"a":2},{"a":')
    expect(r).toEqual({ value: [{ a: 1 }, { a: 2 }], truncated: true })
  })
  it('throws on text without JSON', () => {
    expect(() => extractJson('Tut mir leid, das kann ich nicht.')).toThrow(ParseError)
  })
})

describe('parseEnrichResponse', () => {
  it('validates entries and matches them to the batch', () => {
    const answer = '```json\n' + JSON.stringify([item('estimator'), item('bias'), item('stranger')]) + '\n```'
    const r = parseEnrichResponse(answer, ['estimator', 'bias', 'variance'])
    expect(r.valid.map(v => v.id)).toEqual(['estimator', 'bias'])
    expect(r.unknownIds).toEqual(['stranger'])
    expect(r.missingIds).toEqual(['variance'])
    expect(r.invalid).toEqual([])
  })
  it('reports invalid entries with a reason', () => {
    const answer = JSON.stringify([item('estimator', { translation_de: '' }), item('bias', { explanation_de: '' })])
    const r = parseEnrichResponse(answer, ['estimator', 'bias'])
    expect(r.valid).toEqual([])
    expect(r.invalid.map(p => p.id)).toEqual(['estimator', 'bias'])
    expect(r.invalid[0].error).toMatch(/translation_de/)
    expect(r.missingIds).toEqual([])
  })
  it('fills optional fields with defaults', () => {
    const { ipa: _i, mnemonic_de: _m, confusables: _c, ...minimal } = item('bias')
    const r = parseEnrichResponse(JSON.stringify([minimal]), ['bias'])
    expect(r.valid[0]).toMatchObject({ ipa: '', mnemonic_de: '', confusables: [] })
  })
  it('keeps all example sentences and requires at least one', () => {
    const r = parseEnrichResponse(JSON.stringify([item('bias'), item('variance', { examples_en: [] })]), ['bias', 'variance'])
    expect(r.valid[0].examples_en).toHaveLength(3)
    expect(r.invalid[0]).toMatchObject({ id: 'variance', error: expect.stringMatching(/examples_en/) })
  })
  it('takes a single sentence, also from an answer to the old prompt ("example_en")', () => {
    const { examples_en: _e, ...old } = item('bias')
    const r = parseEnrichResponse(
      JSON.stringify([{ ...old, example_en: 'Old one.' }, item('variance', { examples_en: 'Just one.' })]),
      ['bias', 'variance'],
    )
    expect(r.valid.map(v => v.examples_en)).toEqual([['Old one.'], ['Just one.']])
  })
  it('accepts a single object instead of an array', () => {
    expect(parseEnrichResponse(JSON.stringify(item('bias')), ['bias']).valid).toHaveLength(1)
  })
  it('unwraps an array inside an object (JSON mode of some models)', () => {
    const r = parseEnrichResponse(JSON.stringify({ words: [item('bias'), item('variance')] }), ['bias', 'variance'])
    expect(r.valid.map(v => v.id)).toEqual(['bias', 'variance'])
  })
})

describe('prompts', () => {
  it('includes ids, sentences and the answer format', () => {
    const p = buildEnrichPrompt([
      { id: 'bias', word: 'bias', sentence: 'The estimator has a small bias.', source: 'Paper', current_translation: 'Verzerrung' },
    ])
    expect(p).toContain('"id": "bias"')
    expect(p).toContain('The estimator has a small bias.')
    expect(p).toContain('```json')
    expect(p).toContain('"examples_en": genau 3')
  })
  it('lists problems in the fix prompt', () => {
    expect(buildFixPrompt([{ id: 'bias', error: 'examples_en fehlt' }])).toContain('bias: examples_en fehlt')
  })
})
