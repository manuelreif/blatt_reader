import { z } from 'zod'
import type { Context, Term } from '../db/schema'

/**
 * Version of the prompt's fields, stored as `Term.enrichVersion`. Words enriched with an older one
 * (1: a single example sentence) come again after the new words, and the new answer overwrites the old.
 */
export const ENRICH_VERSION = 2

/** Example sentences Claude is asked for. */
export const EXAMPLE_COUNT = 3

const itemFields = z.object({
  id: z.string().min(1),
  translation_de: z.string().trim().min(1),
  explanation_de: z.string().trim().min(1),
  examples_en: z.array(z.string().trim().min(1)).min(1).max(5),
  ipa: z.string().trim().optional().default(''),
  mnemonic_de: z.string().trim().optional().default(''),
  confusables: z.array(z.string().trim()).max(5).optional().default([]),
})

/** One sentence as a string, or an answer to the old prompt ("example_en"), still counts. */
function liftExamples(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw
  const o = raw as Record<string, unknown>
  const ex = 'examples_en' in o ? o.examples_en : o.example_en
  return { ...o, examples_en: typeof ex === 'string' ? [ex] : ex }
}

export const enrichItemSchema = z.preprocess(liftExamples, itemFields)

export type EnrichItem = z.output<typeof itemFields>

export interface EnrichInput {
  id: string
  word: string
  sentence: string
  source: string
  current_translation: string
}

export function toEnrichInput(term: Term, context?: Context): EnrichInput {
  return {
    id: term.id,
    word: context?.surface && context.surface.toLowerCase() !== term.lemma.toLowerCase()
      ? `${term.lemma} (im Text: ${context.surface})`
      : term.lemma,
    sentence: context?.sentence ?? '',
    source: context?.bookTitle ?? '',
    current_translation: term.translation,
  }
}

export function buildEnrichPrompt(items: EnrichInput[]): string {
  return `Ich lerne Englisch, indem ich englische Bücher und Fachtexte lese. Die folgenden Wörter habe ich beim Lesen nachgeschlagen. Ergänze bitte für jedes Wort:

- "translation_de": die beste deutsche Übersetzung in der Bedeutung, die das Wort in diesem Satz hat (kurz, 1–4 Wörter), immer in der Grundform: Verben im Infinitiv, Nomen im Singular, Adjektive ungebeugt. Bei "grab (im Text: grabbed)" also "schnappen", nicht "schnappte"
- "explanation_de": eine kurze Erklärung auf Deutsch (höchstens 2 Sätze), was das Wort hier bedeutet; bei Fachbegriffen das Fachgebiet nennen
- "examples_en": genau ${EXAMPLE_COUNT} neue, natürliche englische Beispielsätze mit dem Wort in derselben Bedeutung wie im Satz, jeder in einer anderen Situation (nicht der Originalsatz)
- "ipa": die Aussprache in IPA (durchgehend britisch oder durchgehend amerikanisch)
- "mnemonic_de": eine kurze Eselsbrücke auf Deutsch, falls eine gute existiert, sonst ""
- "confusables": englische Wörter, die man leicht damit verwechselt (0–3 Stück)

Antworte ausschließlich mit einem JSON-Array in einem \`\`\`json-Codeblock: ein Objekt pro Wort, in derselben Reihenfolge, die "id" unverändert übernommen. Kein Text davor oder danach.

Beispiel für ein Objekt:
{"id": "bank", "translation_de": "Ufer", "explanation_de": "Hier das Ufer eines Flusses, nicht das Geldinstitut.", "examples_en": ["They had a picnic on the bank of the river.", "The boat drifted towards the opposite bank.", "Heavy rain caused the river to burst its banks."], "ipa": "/bæŋk/", "mnemonic_de": "", "confusables": ["bench"]}

Wörter (${items.length}):
${JSON.stringify(items, null, 1)}`
}

export function buildFixPrompt(problems: { id?: string; error: string }[]): string {
  return `Einige Einträge deiner letzten Antwort waren ungültig:
${problems.map(p => `- ${p.id ?? '(ohne id)'}: ${p.error}`).join('\n')}

Bitte gib nur diese Einträge korrigiert aus, wieder als JSON-Array in einem \`\`\`json-Codeblock mit denselben Feldern und ids.`
}
