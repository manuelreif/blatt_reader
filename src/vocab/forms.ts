import type { Context, Term } from '../db/schema'

/**
 * The form from the text whose sentence translation became the word's translation, if it is not
 * the lemma: "grabbed" was translated in its sentence as "schnappte", the word is saved as "grab".
 * The quiz asks this form so that both sides match, and Claude may replace such a translation with
 * one of the lemma. Undefined if the translation belongs to the lemma itself (a context with the
 * lemma has it too), was typed by the user or came from the dictionary.
 */
export function translatedForm(
  term: Pick<Term, 'lemma' | 'translation'>,
  contexts: Pick<Context, 'surface' | 'translation'>[],
): string | undefined {
  const t = term.translation.trim()
  if (!t) return undefined
  const lemma = term.lemma.trim().toLowerCase()
  const same = contexts.filter(c => c.translation?.trim() === t)
  if (!same.length || same.some(c => c.surface.trim().toLowerCase() === lemma)) return undefined
  const form = same[0].surface.trim()
  if (!form) return undefined
  // "Grabbed" at the start of a sentence is still "grabbed"; a capitalized lemma keeps its case
  return term.lemma === term.lemma.toLowerCase() ? form.toLowerCase() : form
}
