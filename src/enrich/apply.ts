import { db, type Context, type Term } from '../db/schema'
import { plainSense } from '../lookup/lookupService'
import { translatedForm } from '../vocab/forms'
import { ENRICH_VERSION, type EnrichItem } from './templates'

/**
 * The word's translation is only a dictionary sense (or empty): saved without DeepL, or with
 * DeepL offline. Claude's translation in context is better, so it replaces it without asking.
 */
export function translationFromDictionary(term: Pick<Term, 'translation' | 'dictSenses'>): boolean {
  const t = term.translation.trim()
  return !t || term.dictSenses.some(s => s.de.trim() === t || plainSense(s.de) === t)
}

/**
 * Whether Claude's translation replaces the word's own: always where it came from the dictionary
 * or belongs to another form than the lemma (DeepL's "schnappte" for "grabbed", saved as "grab";
 * Claude translates the lemma), otherwise (DeepL for the lemma, typed by the user) only when asked.
 */
export function replacesTranslation(
  term: Pick<Term, 'lemma' | 'translation' | 'dictSenses'>,
  contexts: Pick<Context, 'surface' | 'translation'>[],
  overwrite: boolean,
): boolean {
  return overwrite || translationFromDictionary(term) || translatedForm(term, contexts) !== undefined
}

/**
 * Stores Claude's fields, replacing those of an earlier enrichment. The translation is replaced
 * as `replacesTranslation` says.
 */
export async function applyEnrichment(items: EnrichItem[], opts: { overwriteTranslation: boolean }) {
  const now = Date.now()
  await db.transaction('rw', db.terms, db.contexts, async () => {
    for (const it of items) {
      const term = await db.terms.get(it.id)
      if (!term) continue
      const contexts = await db.contexts.where('termId').equals(term.id).toArray()
      await db.terms.put({
        ...term,
        translation: replacesTranslation(term, contexts, opts.overwriteTranslation) ? it.translation_de : term.translation,
        explanationDe: it.explanation_de,
        exampleEn: it.examples_en.join('\n'),
        ipa: it.ipa || term.ipa,
        mnemonic: it.mnemonic_de || undefined,
        confusables: it.confusables,
        enrichedAt: now,
        enrichVersion: ENRICH_VERSION,
        updatedAt: now,
      })
    }
  })
}
