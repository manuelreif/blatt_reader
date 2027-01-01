import { chromium, expect, test, type Frame, type Page, type Route } from '@playwright/test'
import { readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { createEmptyCard } from 'ts-fsrs'
import { E2E_PASSWORD } from '../playwright.config'
import { FakeDrive } from '../tests/fake-drive'
import { bookFrame, clickWord, fixture, handleOffsets, HANDLES_AT_TEXT, highlightSize, wordPoint } from './helpers'

const TRANSLATIONS: Record<string, string> = { estimator: 'Schätzer', statistical: 'statistisch', bank: 'Ufer' }

/** requests the DeepL mock answered in the current test */
let deeplRequests: { text: string; context?: string }[] = []

async function mockDeepl(page: Page) {
  deeplRequests = []
  await page.route('**/api/translate', async route => {
    const { text, context } = route.request().postDataJSON() as { text: string; context?: string }
    deeplRequests.push({ text, context })
    await route.fulfill({ json: { translation: TRANSLATIONS[text] ?? `DE:${text}`, billedCharacters: text.length } })
  })
}

test.beforeEach(async ({ page }) => {
  await mockDeepl(page)
  // the production build runs behind the password gate; page.request shares the page's cookies
  if (process.env.E2E_PREVIEW) await page.request.post('/login', { form: { password: E2E_PASSWORD } })
  await page.goto('/')
})

test('EPUB: tap a word, save it, enrich it with a pasted answer and review it', async ({ page }) => {
  await page.setInputFiles('[data-testid=book-input]', fixture('sample.epub'))
  await expect(page).toHaveURL(/#\/read\//)
  const frame = await bookFrame(page, 'unbiased estimator')

  await clickWord(page, frame, 'estimator', 1)
  const sheet = page.getByTestId('lookup-sheet')
  await expect(sheet).toContainText('estimator')
  await expect(sheet).toContainText('The unbiased estimator was surprisingly reliable.')
  await expect(sheet).toContainText('Schätzfunktion') // offline dictionary (Ding)
  // the dictionary comes first, DeepL only on request
  await expect(page.getByTestId('deepl-request')).toBeVisible()
  await expect(page.getByTestId('translation-input')).toHaveValue(/Kalkulationsingenieur/) // Ding's first sense
  await expect(sheet).toContainText('Übersetzung (Wörterbuch)')
  expect(deeplRequests).toEqual([])
  await page.getByTestId('deepl-request').click()
  await expect(page.getByTestId('translation-input')).toHaveValue('Schätzer')
  expect(deeplRequests).toEqual([{ text: 'estimator', context: 'The unbiased estimator was surprisingly reliable.' }])
  await page.getByTestId('save-term').click()
  // saving is impossible to miss: a green badge in place of the button and a toast
  await expect(page.getByTestId('saved-state')).toHaveText('✓ Gespeichert')
  await expect(sheet).toContainText('Neu in deinen Vokabeln')
  await expect(page.getByTestId('reader-toast')).toHaveText('✓ „estimator“ gespeichert')

  // a phrase via selection
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()

  // vocabulary list and detail
  await page.goto('/#/vocab')
  await expect(page.getByTestId('term-list')).toContainText('estimator')
  await page.getByTestId('term-list').getByText('estimator').click()
  await expect(page.getByTestId('term-detail')).toContainText('The unbiased estimator was surprisingly reliable.')

  // enrich with a (simulated) Claude answer
  await page.goto('/#/enrich')
  await page.getByTestId('enrich-copy').click()
  await expect(page.getByTestId('enrich-prompt')).toHaveValue(/"id": "estimator"/)
  const answer =
    'Hier ist das Ergebnis:\n```json\n' +
    JSON.stringify([
      {
        id: 'estimator',
        translation_de: 'Schätzer',
        explanation_de: 'Eine Funktion der Daten, die einen unbekannten Parameter schätzt.',
        examples_en: [
          'The sample mean is an unbiased estimator of the population mean.',
          'Choose the estimator with the smallest variance.',
          'This estimator works well for large samples.',
        ],
        ipa: '/ˈɛstɪmeɪtə/',
        mnemonic_de: '',
        confusables: ['estimate'],
      },
    ]) +
    '\n```'
  await page.getByTestId('enrich-answer').fill(answer)
  await page.getByTestId('enrich-check').click()
  await expect(page.getByTestId('enrich-result')).toContainText('1 gültig')
  await page.getByTestId('enrich-apply').click()
  await expect(page.getByText('1 Wörter angereichert')).toBeVisible()

  // the library links to the book's own quiz
  await page.goto('/#/')
  await expect(page.getByTestId('book-quiz')).toHaveText('Quiz · 2 fällig')
  await page.getByTestId('book-quiz').click()
  await expect(page).toHaveURL(/#\/quiz\/.+/)
  await expect(page.getByTestId('quiz-book').locator('option:checked')).toHaveText(/\(2 fällig\)/)

  // quiz: two new cards (EN→DE and cloze)
  for (let i = 0; i < 2; i++) {
    await page.getByTestId('reveal').click()
    await expect(page.getByTestId('card-back')).toContainText('Schätzer')
    await page.getByTestId('rate-good').click()
  }
  await expect(page.getByText('Geschafft!')).toBeVisible()
  // learned through the book's quiz, so nothing is left in the quiz over all books
  await page.getByTestId('quiz-book').selectOption('')
  await expect(page).toHaveURL(/#\/quiz$/)
  await expect(page.getByText('Nichts fällig')).toBeVisible()

  // practice goes on with the learned cards that are not due yet
  await page.getByTestId('practice').click()
  await expect(page.getByTestId('quiz-progress')).toContainText('Freies Üben')
  await page.getByTestId('reveal').click()
  await expect(page.getByTestId('card-stats')).toHaveText('Bisher 2× gefragt, 2 richtig, an 1 Tag')
  await expect(page.getByTestId('rate-again')).toContainText('Falsch')
  await page.getByTestId('rate-again').click()
  await page.getByTestId('quiz-stop').click()
  await expect(page.getByTestId('quiz-summary')).toHaveText('1 Karte · 0 richtig · 1 falsch')
  await expect(page.getByTestId('practice')).toBeVisible()

  // the word's statistics in the vocabulary list
  await page.goto('/#/vocab/estimator')
  await expect(page.getByTestId('term-stats')).toContainText('3× gefragt · 2 richtig · 1 falsch · an 1 Tag')
})

/** Puts words with new cards into the app through "Sicherung einspielen" (faster than saving each in the reader). */
async function restoreWords(page: Page, words: [string, string][], cardTypes = ['en-de'], extra: Record<string, object> = {}) {
  const t0 = Date.now() - 60_000
  const backup = {
    app: 'vokabel-reader',
    version: 1,
    exportedAt: new Date().toISOString(),
    terms: words.map(([lemma, translation], i) => ({
      id: lemma,
      lemma,
      forms: [lemma],
      translation,
      dictSenses: [],
      status: 1,
      tags: [],
      createdAt: t0 + i,
      updatedAt: t0 + i,
      ...extra[lemma],
    })),
    contexts: words.map(([lemma], i) => ({
      termId: lemma,
      bookId: 'b1',
      bookTitle: 'Testbuch',
      surface: lemma,
      sentence: `The ${lemma} was here.`,
      createdAt: t0 + i,
    })),
    cards: words.flatMap(([lemma], i) =>
      cardTypes.map(type => ({ id: `${lemma}|${type}`, termId: lemma, type, due: t0 + i, fsrs: createEmptyCard(new Date(t0 + i)) })),
    ),
    reviewLogs: [],
    settings: [],
  }
  await page.goto('/#/settings')
  await page
    .locator('input[type=file][accept*=json]')
    .setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) })
  await expect(page.getByText(`${words.length} Wörter eingespielt.`)).toBeVisible()
}

test('quiz: the card types are chosen in the quiz, a type switched on gets cards for the saved words', async ({ page }) => {
  await restoreWords(page, [
    ['estimator', 'Schätzer'],
    ['variance', 'Varianz'],
  ])
  await page.goto('/#/quiz')
  await expect(page.getByTestId('quiz-type-en-de')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('quiz-type-cloze')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('quiz-type-de-en')).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByTestId('quiz-progress')).toHaveText('noch 2 · 0 erledigt')

  // "Deutsch → Englisch" on: the two words get such cards right away
  await page.getByTestId('quiz-type-de-en').click()
  await expect(page.getByTestId('quiz-progress')).toHaveText('noch 4 · 0 erledigt')
  // only "Deutsch → Englisch"
  await page.getByTestId('quiz-type-en-de').click()
  await page.getByTestId('quiz-type-cloze').click()
  await expect(page.getByTestId('quiz-progress')).toHaveText('noch 2 · 0 erledigt')
  await expect(page.locator('.card-kind')).toHaveText('Deutsch → Englisch')
  // the last type stays on
  await page.getByTestId('quiz-type-de-en').click()
  await expect(page.getByTestId('quiz-type-de-en')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.nav .badge').first()).toHaveText('2')

  await page.reload()
  await expect(page.getByTestId('quiz-type-de-en')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('quiz-type-en-de')).toHaveAttribute('aria-pressed', 'false')
  await page.goto('/#/settings')
  await expect(page.getByText('Gerade gewählt: Deutsch → Englisch.')).toBeVisible()
})

test('enrich: words enriched with the old prompt come again, the new answer with three examples replaces the old', async ({ page }) => {
  await restoreWords(
    page,
    [
      ['estimator', 'Schätzwert'],
      ['variance', 'Varianz'],
    ],
    ['en-de'],
    { estimator: { explanationDe: 'Alte Erklärung.', exampleEn: 'An old example with the estimator.', enrichedAt: Date.now() - 1000 } },
  )
  await page.goto('/#/enrich')
  await expect(page.getByTestId('enrich-open')).toHaveText('1 Wörter ohne Erklärung, 1 mit älterer Anreicherung')
  await expect(page.getByTestId('enrich-redo')).toContainText('Nach den neuen Wörtern gehen sie')
  await expect(page.getByTestId('enrich-next')).toHaveText('Der nächste Durchgang enthält alle 2 Wörter.')
  await page.getByTestId('enrich-copy').click()
  const prompt = await page.getByTestId('enrich-prompt').inputValue()
  // the new word first
  expect(prompt.indexOf('"id": "variance"')).toBeLessThan(prompt.indexOf('"id": "estimator"'))
  expect(prompt).toContain('"examples_en": genau 3')

  const entry = (id: string, de: string) => ({
    id,
    translation_de: de,
    explanation_de: `Neue Erklärung zu ${id}.`,
    examples_en: [`The ${id} is one.`, `A second ${id} here.`, `Yet another ${id}.`],
  })
  await page.getByTestId('enrich-answer').fill(JSON.stringify([entry('variance', 'Varianz'), entry('estimator', 'Schätzer')]))
  await page.getByTestId('enrich-check').click()
  await expect(page.getByTestId('enrich-result')).toContainText('2 gültig')
  // a redo replaces the translation too, unless unticked
  await expect(page.getByTestId('enrich-overwrite')).toBeChecked()
  await expect(page.getByTestId('enrich-result')).toContainText('Schätzer (statt „Schätzwert“)')
  await page.getByTestId('enrich-apply').click()
  await expect(page.getByText('2 Wörter angereichert')).toBeVisible()
  await expect(page.getByTestId('enrich-open')).toHaveText('0 Wörter ohne Erklärung')

  await page.goto('/#/vocab/estimator')
  await expect(page.getByLabel('Übersetzung')).toHaveValue('Schätzer')
  await expect(page.getByLabel('Erklärung')).toHaveValue('Neue Erklärung zu estimator.')
  await expect(page.getByLabel('Beispielsätze (einer pro Zeile)')).toHaveValue(
    'The estimator is one.\nA second estimator here.\nYet another estimator.',
  )

  // one small under the word, the other two on the back of the quiz card
  await page.goto('/#/quiz')
  await expect(page.getByTestId('card-hint')).toHaveText('The estimator is one.')
  await page.getByTestId('reveal').click()
  await expect(page.getByTestId('card-examples').locator('li')).toHaveCount(2)
  // the answer buttons come before the explanation and the examples
  const buttons = await page.getByTestId('rate-good').boundingBox()
  const examples = await page.getByTestId('card-examples').boundingBox()
  expect(buttons!.y).toBeLessThan(examples!.y)
})

const center = (b: { x: number; y: number; width: number; height: number } | null) => ({ x: b!.x + b!.width / 2, y: b!.y + b!.height / 2 })

test('quiz as tiles: flip, sort with a button, by dragging and with keys, take back, next round, end', async ({ page }) => {
  await restoreWords(
    page,
    [
      ['estimator', 'Schätzer'],
      ['variance', 'Varianz'],
      ['bias', 'Verzerrung'],
    ],
    ['en-de', 'cloze'],
  )
  await page.goto('/#/quiz')
  await page.getByTestId('quiz-style-tiles').click()
  // tiles ask only "Englisch → Deutsch", the cloze cards stay for the card quiz
  const tiles = page.getByTestId('tile')
  await expect(tiles).toHaveCount(3)
  await expect(page.getByTestId('quiz-progress')).toHaveText('Runde 1 · 0 erledigt')

  // a tap flips the tile, ✓ on its back sorts it
  const estimator = tiles.filter({ hasText: 'estimator' })
  await estimator.click()
  await expect(estimator).toHaveClass(/flipped/)
  await expect(estimator).toContainText('Schätzer')
  await estimator.getByTestId('tile-known').click()
  await expect(page.getByTestId('count-known')).toHaveText('1')
  await expect(tiles).toHaveCount(2)

  // dragged onto "Kenn ich nicht"
  const from = center(await tiles.filter({ hasText: 'variance' }).boundingBox())
  const to = center(await page.getByTestId('zone-unknown').boundingBox())
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 8 })
  await expect(page.getByTestId('zone-unknown')).toHaveClass(/over/)
  await page.mouse.up()
  await expect(page.getByTestId('count-unknown')).toHaveText('1')
  await expect(tiles).toHaveCount(1)
  // a drag that ends on the tiles changes nothing
  const bias = center(await tiles.filter({ hasText: 'bias' }).boundingBox())
  await page.mouse.move(bias.x, bias.y)
  await page.mouse.down()
  await page.mouse.move(bias.x - 200, bias.y, { steps: 5 })
  await page.mouse.up()
  await expect(tiles).toHaveCount(1)

  // taken back: the tile is there again
  await page.getByTestId('tile-undo').click()
  await expect(tiles).toHaveCount(2)
  await expect(page.getByTestId('count-unknown')).toHaveText('0')
  // (step by step: "estimator" could be taken back too)
  await expect(page.getByTestId('count-known')).toHaveText('1')

  // keys: ← "Kenn ich nicht", then → "Kenn ich" on the next tile
  await tiles.filter({ hasText: 'variance' }).focus()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowRight')
  // the round is over; after a moment the word not known comes back
  await expect(page.getByTestId('round-done')).toHaveText('Runde 1: 2 ✓ · 1 ✗')
  await expect(page.getByTestId('quiz-progress')).toHaveText('Runde 2 · 3 erledigt')
  await expect(tiles).toHaveCount(1)
  await expect(tiles).toContainText('variance')

  // ⓘ shows everything about the word
  await tiles.first().click()
  await tiles.first().getByTestId('tile-info').click()
  await expect(page.getByTestId('tile-sheet')).toContainText('The variance was here.')
  await expect(page.getByTestId('tile-sheet')).toContainText('Bisher 1× gefragt, 0 richtig')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('tile-sheet')).toHaveCount(0)
  await tiles.first().getByTestId('tile-known').click()

  await expect(page.getByText('Geschafft!')).toBeVisible()
  await expect(page.getByTestId('quiz-summary')).toHaveText('4 Wörter · 3 gekannt · 1 nicht gekannt')
  await expect(page.getByTestId('quiz-others')).toContainText('Noch 3 Karten anderer Art fällig')

  // the style stays on this device; the cloze cards are one tap away
  await page.reload()
  await expect(page.getByTestId('quiz-style-tiles')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Nichts fällig')).toBeVisible()
  await page.getByTestId('quiz-to-cards').click()
  await expect(page.getByTestId('quiz-style-cards')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('reveal')).toBeVisible()

  // the answers count in the word's statistics; the one taken back does not
  await page.goto('/#/vocab/variance')
  await expect(page.getByTestId('term-stats')).toContainText('2× gefragt · 1 richtig · 1 falsch')
})

test('EPUB: selecting a phrase looks up the phrase', async ({ page }) => {
  await page.setInputFiles('[data-testid=book-input]', fixture('sample.epub'))
  const frame = await bookFrame(page, 'gave up')
  await frame.evaluate(() => {
    const p = document.getElementById('p3')!.firstChild as Text
    const i = p.data.indexOf('gave up')
    const r = document.createRange()
    r.setStart(p, i)
    r.setEnd(p, i + 'gave up'.length)
    document.getSelection()!.removeAllRanges()
    document.getSelection()!.addRange(r)
  })
  const sheet = page.getByTestId('lookup-sheet')
  await expect(sheet).toContainText('gave up')
  await expect(sheet).toContainText('Grundform: give up')
})

/** Selects the whole paragraph `id` in the book frame, as dragging the selection handles would. */
const selectParagraph = (frame: Frame, id: string) =>
  frame.evaluate(pid => {
    const r = document.createRange()
    r.selectNodeContents(document.getElementById(pid)!)
    document.getSelection()!.removeAllRanges()
    document.getSelection()!.addRange(r)
  }, id)

const P2 = 'Every estimator has a variance. The unbiased estimator was surprisingly reliable.'

test('EPUB: selecting sentences translates them on request and keeps the translation as a mark note', async ({ page }) => {
  await page.setInputFiles('[data-testid=book-input]', fixture('sample.epub'))
  const frame = await bookFrame(page, 'unbiased estimator')
  await selectParagraph(frame, 'p2')
  const sheet = page.getByTestId('passage-sheet')
  await expect(sheet).toContainText(P2)
  await expect(page.getByTestId('lookup-sheet')).toHaveCount(0)
  await expect(page.getByTestId('passage-deepl')).toBeVisible()
  expect(deeplRequests).toEqual([])

  await page.getByTestId('passage-deepl').click()
  await expect(page.getByTestId('passage-translation')).toHaveText(`DE:${P2}`)
  expect(deeplRequests).toHaveLength(1)
  expect(deeplRequests[0].text).toBe(P2)
  expect(deeplRequests[0].context).toContain('splendid') // the text before goes along as context

  await expect(page.getByTestId('passage-mark')).toHaveText('Markieren mit Übersetzung als Notiz')
  await page.getByTestId('passage-mark').click()
  await expect(page.getByTestId('mark-sheet')).toBeVisible()
  await expect(page.getByTestId('mark-note')).toHaveValue(`DE:${P2}`)
  await expect.poll(() => highlightSize(frame, 'vr-hl-yellow')).toBe(1)
  await expect.poll(() => highlightSize(frame, 'vr-hl-note')).toBe(1)

  // nothing went into the vocabulary
  await page.goto('/#/vocab')
  await expect(page.getByText('Noch keine Vokabeln')).toBeVisible()
})

/** The text of every range of the CSS highlight `name` in the book frame, in drawing order. */
const highlightTexts = (frame: Frame, name: string) =>
  frame.evaluate(
    n => [...((CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights.get(n) ?? [])].map(r => r.toString()),
    name,
  )

/** saved words for the underline tests: new, being learned, known, a phrase saved in another form */
const VOCAB_WORDS: [string, string][] = [
  ['estimator', 'Schätzer'],
  ['river', 'Fluss'],
  ['bank', 'Ufer'],
  ['give up', 'aufgeben'],
]
const VOCAB_EXTRA = { river: { status: 4 }, bank: { status: 6 }, 'give up': { forms: ['give up', 'gave up'] } }

test('EPUB: saved words are underlined by learning status, switched with the key w and in the settings', async ({ page }) => {
  await restoreWords(page, VOCAB_WORDS, ['en-de'], VOCAB_EXTRA)
  await page.goto('/')
  await page.setInputFiles('[data-testid=book-input]', fixture('sample.epub'))
  await expect(page).toHaveURL(/#\/read\//)
  const bookUrl = page.url()
  let frame = await bookFrame(page, 'unbiased estimator')

  // off unless switched on
  await page.waitForTimeout(300)
  expect(await highlightSize(frame, 'vr-vocab-new')).toBe(0)

  await page.keyboard.press('w')
  await expect(page.getByTestId('reader-toast')).toHaveText('Gespeicherte Wörter unterstrichen')
  await expect.poll(() => highlightTexts(frame, 'vr-vocab-new')).toEqual(['estimator', 'estimator', 'gave up'])
  expect(await highlightTexts(frame, 'vr-vocab-learning')).toEqual(['river'])
  // the known word "bank" stays plain, and the key does not touch the mode
  await expect(page.getByTestId('mode-switch')).toContainText('Übersetzen')

  // a word saved now is underlined at once
  await clickWord(page, frame, 'splendid')
  await page.getByTestId('save-term').click()
  await expect(page.getByTestId('saved-state')).toHaveText('✓ Gespeichert')
  await expect.poll(() => highlightTexts(frame, 'vr-vocab-new')).toContain('splendid')

  // a word set to "Bekannt" loses its line
  await page.goto('/#/vocab/estimator')
  await page.getByLabel('Status').selectOption({ label: 'Bekannt' })
  await page.goto(bookUrl)
  frame = await bookFrame(page, 'unbiased estimator')
  await expect.poll(() => highlightTexts(frame, 'vr-vocab-new')).toEqual(['splendid', 'gave up'])

  // the settings show the switch, and turning it off there clears the lines
  await page.goto('/#/settings')
  await expect(page.getByTestId('mark-vocab')).toBeChecked()
  await page.getByTestId('mark-vocab').click()
  await expect(page.getByTestId('mark-vocab')).not.toBeChecked()
  await page.goto(bookUrl)
  frame = await bookFrame(page, 'unbiased estimator')
  await page.waitForTimeout(300)
  expect(await highlightSize(frame, 'vr-vocab-new')).toBe(0)
  expect(await highlightSize(frame, 'vr-vocab-learning')).toBe(0)

  // and w switches it on and off again
  await page.keyboard.press('w')
  await expect.poll(() => highlightSize(frame, 'vr-vocab-learning')).toBe(1)
  await page.keyboard.press('w')
  await expect(page.getByTestId('reader-toast')).toHaveText('Unterstreichung aus')
  await expect.poll(() => highlightSize(frame, 'vr-vocab-learning')).toBe(0)
})

test.describe('touch screen', () => {
  test.use({ hasTouch: true })

  /**
   * Presses `from`, holds it (`hold` ms; 0 for a handle), drags to `to` and lifts the finger, as
   * when selecting on a phone; `whileDragging` runs before the finger lifts.
   */
  async function pressAndDrag(
    page: Page,
    from: { x: number; y: number },
    to: { x: number; y: number },
    { hold = 700, whileDragging }: { hold?: number; whileDragging?: () => Promise<void> } = {},
  ) {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] })
    // (small moves of a resting finger never arrive here: headless Chromium holds back moves
    // within its touch slop of about 15 px; the unit tests cover them)
    if (hold) await page.waitForTimeout(hold)
    for (let i = 1; i <= 4; i++) {
      const point = { x: from.x + ((to.x - from.x) * i) / 4, y: from.y + ((to.y - from.y) * i) / 4 }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] })
    }
    await whileDragging?.()
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.detach()
  }

  /** the middle of a handle of the touch selection, in page coordinates */
  async function handlePoint(page: Page, end: 'start' | 'end') {
    const handle = page.locator(`.selection-handle.${end}`)
    await expect(handle).toBeVisible()
    const b = (await handle.boundingBox())!
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
  }

  test('EPUB: press and drag selects words without a native selection (no native handles, no Touch to Search), its own handles adjust it', async ({ page }) => {
    await page.setInputFiles('[data-testid=book-input]', fixture('sample.epub'))
    const frame = await bookFrame(page, 'gave up')
    const nativeSelection = () => frame.evaluate(() => document.getSelection()!.toString())

    // translate mode: a phrase
    await pressAndDrag(page, await wordPoint(frame, 'gave'), await wordPoint(frame, 'up', 1))
    const lookup = page.getByTestId('lookup-sheet')
    await expect(lookup).toContainText('gave up')
    await expect(lookup).toContainText('Grundform: give up')
    expect(await nativeSelection()).toBe('')
    expect(await highlightSize(frame, 'vr-lookup')).toBe(1)

    // the selection has handles: the start one drags back at once (no holding), the sheet
    // steps aside meanwhile and then shows the longer phrase; long, it becomes a passage
    await pressAndDrag(page, await handlePoint(page, 'start'), await wordPoint(frame, 'finally'), {
      hold: 0,
      whileDragging: () => expect(lookup).toBeHidden(),
    })
    await expect(lookup).toBeVisible()
    await expect(lookup).toContainText('finally gave up')
    await pressAndDrag(page, await handlePoint(page, 'start'), await wordPoint(frame, 'looked'), { hold: 0 })
    await expect(page.getByTestId('passage-sheet')).toContainText('„looked the word up in a dictionary and finally gave up')
    // and back to a phrase with the end handle
    await pressAndDrag(page, await handlePoint(page, 'end'), await wordPoint(frame, 'word'), { hold: 0 })
    await expect(lookup).toContainText('looked the word')
    expect(await nativeSelection()).toBe('')
    await page.keyboard.press('Escape')
    await expect(page.locator('.selection-handles')).toHaveCount(0)
    await expect(lookup).toHaveCount(0)
    await expect.poll(() => highlightSize(frame, 'vr-lookup')).toBe(0)

    // translate mode: a whole sentence opens the passage sheet
    await pressAndDrag(page, await wordPoint(frame, 'Every'), await wordPoint(frame, 'reliable'))
    // up to the word under the finger (here without the full stop after it)
    await expect(page.getByTestId('passage-sheet')).toContainText(`„${P2.slice(0, -1)}“`)
    expect(await nativeSelection()).toBe('')
    await page.keyboard.press('Escape')

    // mark mode: the selection waits for a color
    await page.keyboard.press('m')
    await expect(page.getByTestId('mode-switch')).toContainText('Markieren')
    await pressAndDrag(page, await wordPoint(frame, 'looked'), await wordPoint(frame, 'dictionary'))
    const mark = page.getByTestId('mark-sheet')
    await expect(mark).toContainText('looked the word up in a dictionary')
    expect(await nativeSelection()).toBe('')
    await mark.getByRole('button', { name: 'Grün' }).click()
    await expect.poll(() => highlightSize(frame, 'vr-hl-green')).toBe(1)
    await expect.poll(() => highlightSize(frame, 'vr-lookup')).toBe(0)

    // the browser's own selection (and long-press menu) by finger is refused outside read mode;
    // headless Chromium does not select on a long press, so the events are sent directly
    const refused = (pointerType: string) =>
      frame.evaluate(type => {
        const p = document.getElementById('p1')!
        p.dispatchEvent(new PointerEvent('pointerdown', { pointerType: type, bubbles: true }))
        p.dispatchEvent(new PointerEvent('pointercancel', { pointerType: type, bubbles: true }))
        const select = new Event('selectstart', { bubbles: true, cancelable: true })
        p.firstChild!.dispatchEvent(select)
        const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
        p.dispatchEvent(menu)
        return [select.defaultPrevented, menu.defaultPrevented]
      }, pointerType)
    expect(await refused('touch')).toEqual([true, true])
    expect(await refused('mouse')).toEqual([false, false])
    await page.keyboard.press('l')
    await expect(page.getByTestId('mode-switch')).toContainText('Lesen')
    expect(await refused('touch')).toEqual([false, false])
  })

  test('EPUB: a three-finger tap underlines the saved words and takes the lines away again', async ({ page }) => {
    await restoreWords(page, VOCAB_WORDS, ['en-de'], VOCAB_EXTRA)
    await page.goto('/')
    await page.setInputFiles('[data-testid=book-input]', fixture('sample.epub'))
    const frame = await bookFrame(page, 'unbiased estimator')
    const { x, y } = await wordPoint(frame, 'estimator', 1)
    const cdp = await page.context().newCDPSession(page)
    const tap = async (fingers: number) => {
      const touchPoints = Array.from({ length: fingers }, (_, i) => ({ x: x + i * 60, y: y + i * 20, id: i + 1 }))
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }

    await tap(3)
    await expect(page.getByTestId('reader-toast')).toHaveText('Gespeicherte Wörter unterstrichen')
    await expect.poll(() => highlightTexts(frame, 'vr-vocab-new')).toEqual(['estimator', 'estimator', 'gave up'])
    // neither a mode switch nor a lookup of the word under the fingers
    await page.waitForTimeout(500)
    await expect(page.getByTestId('mode-switch')).toContainText('Übersetzen')
    await expect(page.getByTestId('lookup-sheet')).toHaveCount(0)

    await tap(3)
    await expect(page.getByTestId('reader-toast')).toHaveText('Unterstreichung aus')
    await expect.poll(() => highlightSize(frame, 'vr-vocab-new')).toBe(0)

    // two fingers still switch the mode
    await page.waitForTimeout(500)
    await tap(2)
    await expect(page.getByTestId('mode-switch')).toContainText('Markieren')
    expect(await highlightSize(frame, 'vr-vocab-new')).toBe(0)
    await cdp.detach()
  })

  test('PDF: as wide as the screen, the handles scroll along with the word and go away under the bar', async ({ page }) => {
    await page.setInputFiles('[data-testid=book-input]', fixture('page.pdf'))
    const frame = await bookFrame(page, 'Line 40 tells')
    await page.getByTitle('Zoom umschalten').tap()
    // (the page is drawn again in its new size)
    await expect.poll(async () => (await (await frame.frameElement()).boundingBox())!.height).toBeGreaterThan(1500)
    const word = () => wordPoint(frame, 'river', 11)
    const before = await word()
    await page.touchscreen.tap(before.x, before.y)
    await expect(page.getByTestId('lookup-sheet')).toContainText('Line 12 tells')
    await expect.poll(() => handleOffsets(page, frame)).toEqual(HANDLES_AT_TEXT)

    await page.waitForTimeout(500) // (SelectionHandles looks once more by itself after 350 ms)
    await page.mouse.move(400, 400)
    await page.mouse.wheel(0, 200)
    await expect.poll(async () => Math.round((await word()).y - before.y)).toBe(-200)
    await expect.poll(() => handleOffsets(page, frame)).toEqual(HANDLES_AT_TEXT)

    await page.mouse.wheel(0, before.y - 200)
    await expect.poll(async () => (await word()).y).toBeLessThan(10)
    await expect(page.locator('.selection-handle')).toHaveCount(0)
    await page.mouse.wheel(0, -400)
    await expect.poll(() => handleOffsets(page, frame)).toEqual(HANDLES_AT_TEXT)
  })

  test.describe('phone', () => {
    test.use({ viewport: { width: 400, height: 560 } })

    test('quiz as tiles: a finger drags a tile into a zone, a tap flips one, nothing scrolls', async ({ page }) => {
      await restoreWords(page, [
        ['estimator', 'Schätzer'],
        ['variance', 'Varianz'],
      ])
      await page.goto('/#/quiz')
      await page.getByTestId('quiz-style-tiles').click()
      const tiles = page.getByTestId('tile')
      await expect(tiles).toHaveCount(2)
      // two columns, the zones on screen
      const [a, b] = [(await tiles.nth(0).boundingBox())!, (await tiles.nth(1).boundingBox())!]
      expect(a.y).toBe(b.y)
      const zone = (await page.getByTestId('zone-known').boundingBox())!
      expect(zone.y + zone.height).toBeLessThanOrEqual(560)

      const second = center(b)
      await page.touchscreen.tap(second.x, second.y)
      await expect(tiles.nth(1)).toHaveClass(/flipped/)
      // ⓘ opens the sheet, and the click that follows a tap does not close it right away
      await page.waitForTimeout(500) // (the turn of the tile: until then the box of ⓘ is skewed)
      const info = center(await tiles.nth(1).getByTestId('tile-info').boundingBox())
      await page.touchscreen.tap(info.x, info.y)
      await expect(page.getByTestId('tile-sheet')).toBeVisible()
      await page.waitForTimeout(300)
      await expect(page.getByTestId('tile-sheet')).toBeVisible()
      await page.getByTestId('tile-sheet').getByTitle('Schließen (Esc)').tap()
      await expect(page.getByTestId('tile-sheet')).toHaveCount(0)

      await pressAndDrag(page, center(a), center(zone), {
        hold: 0,
        whileDragging: async () => {
          await expect(page.getByTestId('zone-known')).toHaveClass(/over/)
        },
      })
      await expect(page.getByTestId('count-known')).toHaveText('1')
      await expect(tiles).toHaveCount(1)
      expect(await page.evaluate(() => scrollY)).toBe(0)
    })

    test('EPUB: the sheet goes on top for a word in the lower half, so it does not cover it', async ({ page }) => {
      await page.setInputFiles('[data-testid=book-input]', fixture('sample.epub'))
      const frame = await bookFrame(page, 'details')
      const layer = page.locator('.overlay-layer')
      const lookup = page.getByTestId('lookup-sheet')
      const tap = async (word: string) => {
        const { x, y } = await wordPoint(frame, word)
        await page.touchscreen.tap(x, y)
        await expect(lookup).toContainText(word)
        return y
      }

      const high = await tap('splendid')
      expect(high).toBeLessThan(280)
      await expect(layer).not.toHaveClass(/sheets-top/)
      expect((await lookup.boundingBox())!.y).toBeGreaterThan(high)

      // (the open sheet covers the lower half: close it first)
      await page.keyboard.press('Escape')
      await expect(lookup).toHaveCount(0)
      const low = await tap('details')
      expect(low).toBeGreaterThan(280)
      await expect(layer).toHaveClass(/sheets-top/)
      const box = (await lookup.boundingBox())!
      expect(box.y).toBeLessThan(1)
      expect(box.y + box.height).toBeLessThan(low)
      // the toast moves down out of its way
      await page.getByTestId('save-term').click()
      const toast = (await page.getByTestId('reader-toast').boundingBox())!
      expect(toast.y).toBeGreaterThan(box.y + box.height)
    })
  })
})

test('EPUB: pinch-zoomed in, the lookup sheet shows completely and at normal size', async ({ page }) => {
  await page.setInputFiles('[data-testid=book-input]', fixture('sample.epub'))
  const frame = await bookFrame(page, 'splendid')
  await clickWord(page, frame, 'splendid')
  await expect(page.getByTestId('lookup-sheet')).toBeVisible()
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 })
  await expect.poll(() => page.evaluate(() => window.visualViewport?.scale)).toBe(2)
  await expect
    .poll(() =>
      page.evaluate(() => {
        const r = document.querySelector('[data-testid=lookup-sheet]')!.getBoundingClientRect()
        const vv = window.visualViewport!
        const inside =
          r.left >= vv.offsetLeft - 1 &&
          r.top >= vv.offsetTop - 1 &&
          r.right <= vv.offsetLeft + vv.width + 1 &&
          r.bottom <= vv.offsetTop + vv.height + 1
        // on screen as wide as without zoom (380 px next to the book on a wide screen)
        return { inside, width: Math.round(r.width * vv.scale) }
      }),
    )
    .toEqual({ inside: true, width: 380 })
  await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 })
  await cdp.detach()
})

test('install button: appears when the browser offers installation and replays its dialog', async ({ page }) => {
  // Chrome's real beforeinstallprompt needs an installable, engaged page; a synthetic one behaves the same for the app
  const offerInstall = (outcome: 'accepted' | 'dismissed') =>
    page.evaluate(o => {
      const e = new Event('beforeinstallprompt', { cancelable: true }) as Event & Record<string, unknown>
      e.prompt = async () => void ((window as unknown as Record<string, number>).promptCalls = ((window as unknown as Record<string, number>).promptCalls ?? 0) + 1)
      e.userChoice = Promise.resolve({ outcome: o })
      window.dispatchEvent(e)
    }, outcome)
  const promptCalls = () => page.evaluate(() => (window as unknown as Record<string, number>).promptCalls ?? 0)

  await expect(page.getByText('Noch keine Bücher')).toBeVisible()
  await expect(page.getByTestId('install-app')).toHaveCount(0)
  await offerInstall('dismissed')
  await page.getByTestId('install-app').click()
  expect(await promptCalls()).toBe(1)
  await expect(page.getByTestId('install-app')).toHaveCount(0)

  await page.goto('/#/settings')
  await offerInstall('accepted')
  await page.getByTestId('install-app').click()
  expect(await promptCalls()).toBe(2)
  await expect(page.getByText('Läuft als installierte App')).toBeVisible()
})

test('settings: an own DeepL key goes along with every request and is kept on the device', async ({ page }) => {
  const keys: (string | undefined)[] = []
  await page.route('**/api/translate', async route => {
    const key = route.request().headers()['x-deepl-key']
    keys.push(key)
    await route.fulfill({ json: { translation: 'Ufer', billedCharacters: 4, keySource: key ? 'own' : 'server' } })
  })
  await page.goto('/#/settings')
  await page.getByRole('button', { name: 'DeepL testen' }).click()
  await expect(page.getByText('(abgerechnet: 4 Zeichen, Key des Servers)')).toBeVisible()

  await page.getByTestId('deepl-key').fill('1234abcd-ef:fx')
  await page.getByRole('button', { name: 'DeepL testen' }).click()
  await expect(page.getByText('(abgerechnet: 4 Zeichen, eigener Key)')).toBeVisible()
  expect(keys).toEqual([undefined, '1234abcd-ef:fx'])

  await page.reload()
  await expect(page.getByTestId('deepl-key')).toHaveValue('1234abcd-ef:fx')
})

test('Gemini: with an own key the words are enriched in one step, straight from the browser', async ({ page }) => {
  const requests: { key?: string; url: string; prompt: string }[] = []
  await page.route('https://generativelanguage.googleapis.com/**', async route => {
    const req = route.request()
    const prompt = (req.postDataJSON() as { contents: { parts: { text: string }[] }[] }).contents[0].parts[0].text
    requests.push({ key: req.headers()['x-goog-api-key'], url: req.url(), prompt })
    // "Gemini testen" translates "bank" in its sentence, like a lookup without DeepL
    const items = prompt.includes('Translate only "bank"')
      ? { translation: 'Ufer' }
      : prompt.includes('"id": "estimator"')
      ? [
          {
            id: 'estimator',
            translation_de: 'Schätzer',
            explanation_de: 'Eine Funktion der Daten, die einen unbekannten Parameter schätzt.',
            examples_en: ['The sample mean is an unbiased estimator.'],
            ipa: '/ˈɛstɪmeɪtə/',
            mnemonic_de: '',
            confusables: [],
          },
        ]
      : []
    await route.fulfill({
      json: { candidates: [{ content: { parts: [{ text: JSON.stringify(items) }] }, finishReason: 'STOP' }] },
      headers: { 'access-control-allow-origin': '*' },
    })
  })
  await page.setInputFiles('[data-testid=book-input]', fixture('sample.epub'))
  const frame = await bookFrame(page, 'unbiased estimator')
  await clickWord(page, frame, 'estimator', 1)
  await page.getByTestId('save-term').click()
  await expect(page.getByTestId('saved-state')).toBeVisible()

  // without a key there is no Gemini button
  await page.goto('/#/enrich')
  await expect(page.getByTestId('enrich-copy')).toBeVisible()
  await expect(page.getByTestId('enrich-gemini')).toHaveCount(0)

  await page.goto('/#/settings')
  await page.getByTestId('gemini-key').fill('AIza-e2e')
  await page.getByRole('button', { name: 'Gemini testen' }).click()
  await expect(page.getByText(/^OK: „bank“/)).toBeVisible()

  await page.goto('/#/enrich')
  await page.getByTestId('enrich-gemini').click()
  await expect(page.getByTestId('enrich-result')).toContainText('1 gültig')
  await page.getByTestId('enrich-apply').click()
  await expect(page.getByText('1 Wörter angereichert')).toBeVisible()
  expect(requests).toHaveLength(2)
  expect(requests.every(r => r.key === 'AIza-e2e' && !r.url.includes('AIza'))).toBe(true)
  expect(requests[1].url).toContain('/models/gemini-flash-lite-latest:generateContent')
  expect(requests[1].prompt).toContain('The unbiased estimator was surprisingly reliable.')

  await page.goto('/#/vocab')
  await page.getByTestId('term-list').getByText('estimator').click()
  await expect(page.getByTestId('term-detail')).toContainText('Eine Funktion der Daten')
})

test('settings: "always" asks DeepL at once, for words and for sentences', async ({ page }) => {
  await page.goto('/#/settings')
  await page.getByTestId('deepl-mode').selectOption('always')
  await page.goto('/#/')
  await page.setInputFiles('[data-testid=book-input]', fixture('sample.epub'))
  const frame = await bookFrame(page, 'unbiased estimator')
  await clickWord(page, frame, 'estimator', 1)
  await expect(page.getByTestId('translation-input')).toHaveValue('Schätzer')
  await expect(page.getByTestId('deepl-request')).toHaveCount(0)

  await page.keyboard.press('Escape')
  await selectParagraph(frame, 'p2')
  await expect(page.getByTestId('passage-translation')).toHaveText(`DE:${P2}`)
})

test('EPUB: reader modes – read mode looks nothing up, marks are kept with color and note', async ({ page }) => {
  await page.setInputFiles('[data-testid=book-input]', fixture('sample.epub'))
  let frame = await bookFrame(page, 'splendid')
  const modeSwitch = page.getByTestId('mode-switch')
  await expect(modeSwitch).toContainText('Übersetzen')

  // read mode: a tap on a word does not open the lookup
  await page.keyboard.press('l')
  await expect(modeSwitch).toContainText('Lesen')
  const wave = page.getByTestId('mode-wave')
  await expect(wave).toContainText('Lesemodus')
  await expect(wave).toHaveCSS('pointer-events', 'none')
  await expect(wave).toHaveCount(0, { timeout: 3000 })
  await clickWord(page, frame, 'splendid')
  await page.waitForTimeout(400)
  await expect(page.getByTestId('lookup-sheet')).toHaveCount(0)

  // mark mode: a tap marks the word at once
  await modeSwitch.click() // read → translate
  await modeSwitch.click() // translate → mark
  await expect(modeSwitch).toContainText('Markieren')
  await clickWord(page, frame, 'splendid')
  const sheet = page.getByTestId('mark-sheet')
  await expect(sheet).toContainText('splendid')
  await expect.poll(() => highlightSize(frame, 'vr-hl-yellow')).toBe(1)
  await sheet.getByRole('button', { name: 'Grün' }).click()
  await expect.poll(() => highlightSize(frame, 'vr-hl-green')).toBe(1)
  expect(await highlightSize(frame, 'vr-hl-yellow')).toBe(0)
  await sheet.getByTestId('mark-note').fill('schönes Wort')
  await sheet.getByTitle('Schließen (Esc)').click()
  await expect(sheet).toHaveCount(0)

  // a selection over two paragraphs waits for a color
  await frame.evaluate(() => {
    const a = document.getElementById('p2')!.firstChild as Text
    const b = document.getElementById('p3')!.firstChild as Text
    const r = document.createRange()
    r.setStart(a, a.data.indexOf('unbiased'))
    r.setEnd(b, 'She looked'.length)
    document.getSelection()!.removeAllRanges()
    document.getSelection()!.addRange(r)
  })
  await expect(sheet).toContainText('Farbe antippen')
  await sheet.getByRole('button', { name: 'Blau' }).click()
  await expect.poll(() => highlightSize(frame, 'vr-hl-blue')).toBe(1)

  // after a reload: mode and marks are still there, the list shows them in reading order
  await page.reload()
  frame = await bookFrame(page, 'splendid')
  await expect(modeSwitch).toContainText('Markieren')
  await expect.poll(() => highlightSize(frame, 'vr-hl-green')).toBe(1)
  await expect.poll(() => highlightSize(frame, 'vr-hl-note')).toBe(1)
  await page.getByTestId('mark-list-button').click()
  const list = page.getByTestId('mark-list')
  await expect(list.locator('.mark-item')).toHaveCount(2)
  await expect(list.locator('.mark-item').first()).toContainText('splendid')
  await expect(list.locator('.mark-item').first()).toContainText('schönes Wort')
  await expect(list.locator('.mark-item').nth(1)).toContainText('unbiased estimator was surprisingly reliable. She looked')

  // tapping a mark opens it; deleting removes it
  await list.locator('.mark-item').nth(1).click()
  await expect(sheet.getByTestId('mark-note')).toHaveValue('')
  await sheet.getByRole('button', { name: 'Löschen' }).click()
  await expect.poll(() => highlightSize(frame, 'vr-hl-blue')).toBe(0)
  await clickWord(page, frame, 'splendid')
  await expect(sheet.getByTestId('mark-note')).toHaveValue('schönes Wort')
  await sheet.getByRole('button', { name: 'Nachschlagen' }).click()
  await expect(page.getByTestId('lookup-sheet')).toContainText('splendid')

  // translate mode: a tap on a marked word looks it up as before
  await page.keyboard.press('Escape')
  await page.keyboard.press('u')
  await clickWord(page, frame, 'splendid')
  await expect(page.getByTestId('lookup-sheet')).toContainText('splendid')
})

test('PDF: a word hyphenated across lines is joined', async ({ page }) => {
  await page.setInputFiles('[data-testid=book-input]', fixture('sample.pdf'))
  await expect(page).toHaveURL(/#\/read\//)
  const frame = await bookFrame(page, 'tical model')
  await clickWord(page, frame, 'tical model', 0, 2)
  const sheet = page.getByTestId('lookup-sheet')
  await expect(sheet).toContainText('statistical')
  await expect(sheet).toContainText('We fit a statistical model to the survey data.')
  await page.getByTestId('deepl-request').click()
  await expect(page.getByTestId('translation-input')).toHaveValue('statistisch')
})

test('PDF: a mark is drawn on the text layer and comes back after a reload', async ({ page }) => {
  await page.setInputFiles('[data-testid=book-input]', fixture('sample.pdf'))
  let frame = await bookFrame(page, 'tical model')
  await page.keyboard.press('m')
  await clickWord(page, frame, 'survey')
  await expect(page.getByTestId('mark-sheet')).toContainText('survey')
  await expect.poll(() => highlightSize(frame, 'vr-hl-yellow')).toBe(1)
  await page.reload()
  frame = await bookFrame(page, 'tical model')
  await expect.poll(() => highlightSize(frame, 'vr-hl-yellow')).toBe(1)
})

test('PDF: saved words are underlined on the text layer, also across a line end', async ({ page }) => {
  await restoreWords(page, [['statistical', 'statistisch'], ['survey', 'Umfrage']], ['en-de'], { survey: { status: 3 } })
  await page.getByTestId('mark-vocab').click()
  await expect(page.getByTestId('mark-vocab')).toBeChecked()
  await page.goto('/')
  await page.setInputFiles('[data-testid=book-input]', fixture('sample.pdf'))
  const frame = await bookFrame(page, 'tical model')
  await expect.poll(() => highlightSize(frame, 'vr-vocab-new')).toBe(1)
  expect((await highlightTexts(frame, 'vr-vocab-new'))[0].replace(/\s/g, '')).toBe('statis-tical')
  expect(await highlightTexts(frame, 'vr-vocab-learning')).toEqual(['survey'])
})

test('PDF: links count only in read mode, elsewhere a tap looks up the word under the link', async ({ page }) => {
  await page.context().route('https://example.org/**', r => r.fulfill({ body: 'linked page' }))
  const popups: string[] = []
  page.context().on('page', p => popups.push(p.url()))
  await page.setInputFiles('[data-testid=book-input]', fixture('sample.pdf'))
  const frame = await bookFrame(page, 'robust procedure')
  await expect.poll(() => frame.evaluate(() => document.querySelectorAll('.annotationLayer a[href]').length)).toBe(1)

  // translate mode (default): the word, not the link
  await clickWord(page, frame, 'robust')
  const sheet = page.getByTestId('lookup-sheet')
  await expect(sheet).toContainText('Heteroscedasticity was tested with a robust procedure.')
  await page.keyboard.press('Escape')
  await expect(sheet).toHaveCount(0)

  // read mode: the link opens
  await page.keyboard.press('l')
  await expect(page.getByTestId('mode-switch')).toContainText('Lesen')
  const popup = page.context().waitForEvent('page')
  await clickWord(page, frame, 'robust')
  await expect.poll(async () => (await popup).url()).toBe('https://example.org/robust')
  expect(popups).toHaveLength(1)
  await expect(sheet).toHaveCount(0)
})

test('EPUB: outside read mode a tap on a link looks the word up', async ({ page }) => {
  await page.setInputFiles('[data-testid=book-input]', fixture('sample.epub'))
  const frame = await bookFrame(page, 'glossary')
  await clickWord(page, frame, 'glossary')
  await expect(page.getByTestId('lookup-sheet')).toContainText('See the glossary for details.')
})

test('production build: scripts inside an EPUB are blocked by the CSP', async ({ page }) => {
  test.skip(!process.env.E2E_PREVIEW, 'CSP is only set in the production build')
  await page.setInputFiles('[data-testid=book-input]', fixture('scripted.epub'))
  await bookFrame(page, 'unbiased estimator')
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => document.body.dataset.pwned)).toBeUndefined()
})

test('dictionary: stored completely for offline use, then found without network', async ({ page }) => {
  await page.goto('/#/settings')
  const section = page.getByTestId('dict-offline')
  await expect(section).toContainText(/Offline gespeichert: \d+ von 558 Teilen/)
  await page.getByTestId('dict-download').click()
  await expect(section).toContainText('Komplett offline gespeichert', { timeout: 45_000 })

  await page.route('**/dict/en-de/**', r => r.abort())
  await page.goto('/')
  await page.reload() // forget shards already loaded into memory
  await page.setInputFiles('[data-testid=book-input]', fixture('sample.epub'))
  const frame = await bookFrame(page, 'unbiased estimator')
  await clickWord(page, frame, 'estimator', 1)
  await expect(page.getByTestId('lookup-sheet')).toContainText('Schätzfunktion')
})

test.describe('offline (no service worker, so page.route sees every request)', () => {
  test.use({ serviceWorkers: 'block' })

  test('dictionary: a part not stored yet shows a hint instead of "no entry"', async ({ page }) => {
    await page.route(/\/dict\/en-de\/(?!index)[^/]+\.json$/, r => r.abort())
    await page.setInputFiles('[data-testid=book-input]', fixture('sample.epub'))
    const frame = await bookFrame(page, 'unbiased estimator')
    await clickWord(page, frame, 'estimator', 1)
    await expect(page.getByTestId('dict-unavailable')).toBeVisible()
    await expect(page.getByTestId('lookup-sheet')).not.toContainText('Kein Eintrag')
  })

  test('DeepL: a word saved offline gets its translation later', async ({ page }) => {
    const offline = (route: Route) => route.abort()
    await page.route('**/api/translate', offline)
    await page.setInputFiles('[data-testid=book-input]', fixture('sample.epub'))
    const frame = await bookFrame(page, 'unbiased estimator')
    await clickWord(page, frame, 'estimator', 1)
    const sheet = page.getByTestId('lookup-sheet')
    await page.getByTestId('deepl-request').click()
    await expect(sheet).toContainText('Keine Verbindung')
    await expect(page.getByTestId('translation-input')).not.toHaveValue('') // dictionary fallback
    await page.getByTestId('save-term').click()
    await expect(page.getByTestId('deepl-pending')).toBeVisible()

    await page.goto('/#/settings')
    const pending = page.getByTestId('deepl-pending-settings')
    await expect(pending).toContainText('1 gespeicherte Wörter warten')
    await page.getByRole('button', { name: 'Jetzt nachholen' }).click()
    await expect(pending).toContainText('Fehler') // still offline

    await page.unroute('**/api/translate', offline)
    await page.getByRole('button', { name: 'Jetzt nachholen' }).click()
    await expect(pending).toContainText('1 nachgeholt')

    await page.goto('/#/vocab/estimator')
    const detail = page.getByTestId('term-detail')
    await expect(detail).toContainText('im Satz: Schätzer')
    await expect(page.getByTestId('term-list')).toContainText('Schätzer')
  })
})

test("DeepL's quota used up: with a Gemini key, Gemini steps in", async ({ page }) => {
  await page.route('**/api/translate', route =>
    route.fulfill({ status: 502, json: { error: 'DeepL-Key des Servers: Kontingent aufgebraucht', quota: true } }),
  )
  const prompts: string[] = []
  await page.route('https://generativelanguage.googleapis.com/**', async route => {
    prompts.push((route.request().postDataJSON() as { contents: { parts: { text: string }[] }[] }).contents[0].parts[0].text)
    await route.fulfill({ json: { candidates: [{ content: { parts: [{ text: '{"translation": "Schätzer"}' }] } }] } })
  })
  await page.setInputFiles('[data-testid=book-input]', fixture('sample.epub'))
  const frame = await bookFrame(page, 'unbiased estimator')

  // without a Gemini key the quota error stays
  await clickWord(page, frame, 'estimator', 1)
  await expect(page.getByTestId('deepl-request')).toHaveText('+ DeepL') // the server lends its DeepL key
  await page.getByTestId('deepl-request').click()
  await expect(page.getByTestId('lookup-sheet')).toContainText('Kontingent aufgebraucht')
  expect(prompts).toEqual([])

  await page.goto('/#/settings')
  await page.getByTestId('gemini-key').fill('AIza-e2e')
  await page.goBack()
  const again = await bookFrame(page, 'unbiased estimator')
  await clickWord(page, again, 'estimator', 1)
  await page.getByTestId('deepl-request').click()
  await expect(page.getByTestId('translation-input')).toHaveValue('Schätzer')
  await expect(page.getByTestId('lookup-sheet')).toContainText('Übersetzung (Gemini)')
  expect(prompts).toHaveLength(1)
})

test('production build: password gate', async ({ browser, request }) => {
  test.skip(!process.env.E2E_PREVIEW, 'the gate runs in the preview server, started with APP_PASSWORD')
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL })
  const page = await context.newPage()
  await page.goto('/')
  await expect(page).toHaveURL(/\/login$/)
  await page.getByLabel('Passwort').fill('falsch')
  await page.getByRole('button', { name: 'Anmelden' }).click()
  await expect(page.getByRole('alert')).toContainText('Falsches Passwort')
  await page.getByLabel('Passwort').fill(E2E_PASSWORD)
  await page.getByRole('button', { name: 'Anmelden' }).click()
  await expect(page.locator('nav')).toContainText('Bibliothek')
  const cookie = (await context.cookies()).find(c => c.name === 'vr_session')
  expect(cookie?.httpOnly).toBe(true)
  expect(cookie!.expires * 1000 - Date.now()).toBeGreaterThan(390 * 24 * 60 * 60 * 1000)
  await context.close()

  // without a session: installable (manifest), but nothing else
  expect((await request.get('/manifest.webmanifest')).status()).toBe(200)
  expect((await request.get('/screenshots/narrow-1.jpg')).status()).toBe(200)
  // the legal pages too (static files of the build), the private edition has no imprint
  const privacy = await request.get('/datenschutz')
  expect(privacy.status()).toBe(200)
  expect(await privacy.text()).toContain('Ein Cookie hält dich angemeldet')
  expect((await request.get('/lizenzen')).status()).toBe(200)
  expect((await request.get('/licenses/GPL-2.0.txt')).status()).toBe(200)
  expect((await request.get('/impressum')).status()).toBe(401)
  expect((await request.get('/dict/en-de/index.json')).status()).toBe(401)
  expect((await request.post('/api/translate', { data: { text: 'bank' } })).status()).toBe(401)
})

/** Google Identity Services: hands out a token without a popup. */
const GIS_STUB = `window.google = { accounts: { oauth2: {
  initTokenClient: cfg => ({ requestAccessToken: () => setTimeout(() => cfg.callback({ access_token: 'e2e-token', expires_in: 3599, scope: cfg.scope }), 50) }),
  hasGrantedAllScopes: () => true,
  revoke: (_token, done) => done && done(),
} } }`

/** Replaces Google (login script and Drive API) with the in-memory FakeDrive from the unit tests. */
async function mockGoogle(page: Page): Promise<FakeDrive> {
  const fake = new FakeDrive()
  fake.token = 'e2e-token'
  await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({ contentType: 'text/javascript', body: GIS_STUB }))
  await page.route('https://www.googleapis.com/**', async route => {
    const req = route.request()
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization, content-type',
      'access-control-allow-methods': 'GET, POST, PATCH, PUT',
      'access-control-expose-headers': 'location',
    }
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const res = fake.handle({
      method: req.method(),
      url: req.url(),
      body: req.postDataBuffer(),
      authorization: (await req.allHeaders())['authorization'],
    })
    await route.fulfill({ status: res.status, headers: { ...res.headers, ...cors }, body: typeof res.body === 'string' ? res.body : Buffer.from(res.body) })
  })
  return fake
}

test.describe('Google Drive (Google replaced by a stub)', () => {
  // page.route does not see requests that a service worker makes
  test.use({ serviceWorkers: 'block' })

  test('books arrive by themselves, a removed one stays away, vocabulary goes both ways', async ({ page }) => {
    const fake = await mockGoogle(page)
    // "another device" connected before: app folder with a book and the sync file holding one word;
    // it still has the name from before the rename, which stays in use
    const app = fake.folder('Vokabel-Reader', 'root', { vokabelReader: 'root' })
    fake.add({ name: 'The Test Book.epub', parents: [app.id], mimeType: 'application/epub+zip', content: readFileSync(fixture('sample.epub')) })
    const now = Date.now()
    const serendipity = { id: 'serendipity', lemma: 'serendipity', forms: ['serendipity'], translation: 'glücklicher Zufall', dictSenses: [], status: 1, tags: [], createdAt: now, updatedAt: now }
    const syncFile = fake.add({
      name: 'vokabel-reader-sync.json',
      parents: [app.id],
      mimeType: 'application/json',
      content: JSON.stringify({ app: 'vokabel-reader', version: 1, exportedAt: new Date().toISOString(), terms: [serendipity], contexts: [], cards: [], reviewLogs: [], settings: [] }),
    })
    const syncedTerms = () => (JSON.parse(fake.text(syncFile.id)).terms as { id: string }[]).map(t => t.id).sort()

    await page.goto('/#/settings')
    const section = page.getByTestId('drive-settings')
    await expect(section).toBeVisible()
    test.skip((await section.textContent())!.includes('Nicht eingerichtet'), 'built without VITE_GOOGLE_CLIENT_ID')
    await section.getByRole('button', { name: 'Mit Google verbinden' }).click()
    await expect(page.getByTestId('drive-sync-status')).toContainText('1 neues Buch, 1 neues Wort')
    await expect(page.getByTestId('book-sources')).toContainText('Vokabel-Reader')
    expect(syncedTerms()).toEqual(['serendipity'])

    await page.goto('/#/vocab')
    await expect(page.getByTestId('term-list')).toContainText('serendipity')

    // the downloaded book opens like any other; a word saved there goes to Drive with the next sync
    await page.goto('/')
    await expect(page.locator('.book-title')).toHaveText(['The Test Book'])
    await expect(page.getByTestId('drive-bar')).toContainText('Bücher aus Vokabel-Reader')
    await expect(page.getByTestId('drive-bar').getByRole('link', { name: 'Vokabel-Reader' })).toHaveAttribute(
      'href',
      `https://drive.google.com/drive/folders/${app.id}`,
    )
    await page.locator('.book-open').click()
    const frame = await bookFrame(page, 'unbiased estimator')
    await clickWord(page, frame, 'estimator', 1)
    await page.getByTestId('deepl-request').click()
    await expect(page.getByTestId('translation-input')).toHaveValue('Schätzer')
    await page.getByTestId('save-term').click()
    await expect(page.getByTestId('lookup-sheet')).toContainText('Neu in deinen Vokabeln')
    // a mark goes along, too
    await page.keyboard.press('Escape')
    await page.keyboard.press('m')
    await clickWord(page, frame, 'splendid')
    await expect(page.getByTestId('mark-sheet')).toContainText('splendid')
    await page.goto('/#/settings')
    await page.getByRole('button', { name: 'Jetzt abgleichen' }).click()
    await expect.poll(syncedTerms).toEqual(['estimator', 'serendipity'])
    expect((JSON.parse(fake.text(syncFile.id)).highlights as { text: string }[]).map(h => h.text)).toEqual(['splendid'])

    // removed from the library: not downloaded again, until asked for
    await page.goto('/')
    page.once('dialog', dialog => void dialog.accept())
    await page.getByTitle('Buch entfernen').click()
    await expect(page.locator('.book-title')).toHaveCount(0)
    await page.goto('/#/settings')
    await page.getByRole('button', { name: 'Jetzt abgleichen' }).click()
    await expect(page.getByTestId('drive-sync-status')).toContainText('Letzter Abgleich')
    await expect(section).toContainText('1 Buch aus Drive wird nicht geladen')
    await page.goto('/')
    await expect(page.locator('.book-title')).toHaveCount(0)
    await page.goto('/#/settings')
    await page.getByRole('button', { name: 'Wieder laden' }).click()
    await expect(page.getByTestId('drive-sync-status')).toContainText('1 neues Buch')
    await page.goto('/')
    await expect(page.locator('.book-title')).toHaveText(['The Test Book'])
  })

  test('several books folders: pick a shared folder in the browser, filter the library by folder', async ({ page }) => {
    const fake = await mockGoogle(page)
    const app = fake.folder('Blatt-Reader', 'root', { vokabelReader: 'root' })
    fake.add({ name: 'The Test Book.epub', parents: [app.id], mimeType: 'application/epub+zip', content: readFileSync(fixture('sample.epub')) })
    const shared = fake.add({ name: 'Paper von Anna', mimeType: 'application/vnd.google-apps.folder', parents: ['annas-root'], sharedWithMe: true, owner: 'Anna' })
    fake.add({ name: 'paper.pdf', parents: [shared.id], mimeType: 'application/pdf', content: readFileSync(fixture('sample.pdf')) })
    await page.setViewportSize({ width: 400, height: 800 })

    await page.goto('/#/settings')
    const section = page.getByTestId('drive-settings')
    await expect(section).toBeVisible()
    test.skip((await section.textContent())!.includes('Nicht eingerichtet'), 'built without VITE_GOOGLE_CLIENT_ID')
    await section.getByRole('button', { name: 'Mit Google verbinden' }).click()
    await expect(page.getByTestId('drive-sync-status')).toContainText('1 neues Buch')

    // no link to copy: tap through "Für mich freigegeben"
    await section.getByRole('button', { name: '+ Ordner hinzufügen' }).click()
    const picker = page.getByTestId('folder-picker')
    await picker.getByRole('button', { name: /Für mich freigegeben/ }).click()
    await expect(picker.getByRole('button', { name: /Paper von Anna/ })).toContainText('geteilt von Anna')
    await picker.getByRole('button', { name: /Paper von Anna/ }).click()
    await expect(picker).toContainText('1 Buch direkt hier')
    await picker.getByRole('button', { name: 'Diesen Ordner hinzufügen' }).click()
    await expect(picker).toHaveCount(0)
    const sources = page.getByTestId('book-sources')
    await expect(sources.locator('li', { hasText: 'Paper von Anna' })).toContainText('1 Buch')
    expect(fake.files.get(app.id)!.appProperties).toMatchObject({ [`bookSource_${shared.id}`]: '1' })

    await page.goto('/')
    await expect(page.getByTestId('drive-bar')).toContainText('Bücher aus Blatt-Reader und Paper von Anna')
    const filter = page.getByTestId('library-filter')
    await expect(filter.getByRole('button')).toHaveText(['Alle 2', 'Blatt-Reader 1', 'Paper von Anna 1'])
    await filter.getByRole('button', { name: /Paper von Anna/ }).click()
    await expect(page.locator('.book-title')).toHaveText(['A Statistical Paper'])
    // phone width: the chips scroll, the page does not get wider
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(400)

    // removed from the list: the book stays, now under "Sonstige"
    await page.goto('/#/settings')
    page.once('dialog', dialog => void dialog.accept())
    await sources.getByRole('button', { name: 'Entfernen' }).click()
    await expect(sources).not.toContainText('Paper von Anna')
    expect(fake.files.get(app.id)!.appProperties).toEqual({ vokabelReader: 'root' })
    await page.goto('/')
    await expect(filter.getByRole('button')).toHaveText(['Alle 2', 'Blatt-Reader 1', 'Sonstige 1'])
    // the chosen folder is gone: all books again
    await expect(filter.getByRole('button', { name: /Alle/ })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.book-title')).toHaveCount(2)
  })
})

test.describe('book files on disk', () => {
  /** The files Chromium stores for the books: IndexedDB keeps big values next to its database, not in it. */
  const blobFiles = (profile: string) =>
    (readdirSync(profile, { recursive: true }) as string[])
      .filter(f => f.includes('.indexeddb.blob'))
      .map(f => join(profile, f))
      .filter(f => statSync(f).isFile())

  /** A browser with a profile on disk, so that it can be closed and started again. */
  async function launch(profile: string, prepare?: (page: Page) => Promise<unknown>) {
    const context = await chromium.launchPersistentContext(profile, {
      baseURL: test.info().project.use.baseURL,
      viewport: { width: 400, height: 800 },
      // page.route does not see requests that a service worker makes
      serviceWorkers: 'block',
    })
    const page = context.pages()[0]
    if (process.env.E2E_PREVIEW) await page.request.post('/login', { form: { password: E2E_PASSWORD } })
    await prepare?.(page)
    return { context, page }
  }

  test('a book whose file the browser lost comes back from Google Drive, by a tap or with the sync', async ({}, info) => {
    const profile = info.outputPath('profile')
    let { context, page } = await launch(profile)
    let fake = await mockGoogle(page)
    const app = fake.folder('Blatt-Reader', 'root', { vokabelReader: 'root' })
    fake.add({ name: 'paper.pdf', parents: [app.id], mimeType: 'application/pdf', content: readFileSync(fixture('pages.pdf')) })
    const restart = async () => {
      await context.close()
      const files = fake.files
      for (const f of blobFiles(profile)) rmSync(f)
      ;({ context, page } = await launch(profile))
      fake = await mockGoogle(page)
      fake.files = files
    }
    await page.goto('/#/settings')
    const section = page.getByTestId('drive-settings')
    await expect(section).toBeVisible()
    if ((await section.textContent())!.includes('Nicht eingerichtet')) {
      await context.close()
      test.skip(true, 'built without VITE_GOOGLE_CLIENT_ID')
    }
    await section.getByRole('button', { name: 'Mit Google verbinden' }).click()
    await expect(page.getByTestId('drive-sync-status')).toContainText('1 neues Buch')
    await page.goto('/')
    await page.locator('.book-open').click()
    const label = () => page.locator('.reader-foot .muted') // (`page` changes with a restart)
    await expect(label()).toContainText('Seite 1 /')
    await page.keyboard.press('ArrowRight')
    await expect(label()).toContainText('Seite 2 /')
    await page.waitForTimeout(1500) // the reader saves the position after a pause
    // the login is over: no sync by itself after the restart
    await page.evaluate(() => localStorage.setItem('vr_google_token', JSON.stringify({ accessToken: 'old', expiresAt: 0 })))

    await restart()
    await page.goto('/')
    await expect(page.locator('.book')).toContainText('Datei fehlt')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(400)
    await page.locator('.book-open').click()
    await expect(page.getByTestId('book-lost')).toContainText('dein Lesestand und deine Markierungen bleiben')
    await page.getByTestId('book-restore').click()
    await expect(label()).toContainText('Seite 2 /')
    await expect(page.getByTestId('book-lost')).toHaveCount(0)

    // from then on it opens from this device, without asking Drive
    const asked = fake.log.length
    await page.getByRole('link', { name: 'Zur Bibliothek' }).click()
    await expect(page.locator('.book-title')).toHaveCount(1)
    await expect(page.locator('.book')).not.toContainText('Datei fehlt')
    await page.locator('.book-open').click()
    await expect(label()).toContainText('Seite 2 /')
    expect(fake.log).toHaveLength(asked)

    // lost again, this time with a valid login: the sync at the start repairs it
    await restart()
    await page.goto('/#/settings')
    await expect(page.getByTestId('drive-sync-status')).toContainText('1 Buch repariert')
    await page.goto('/')
    await expect(page.locator('.book')).not.toContainText('Datei fehlt')
    await context.close()
  })

  test('production build: a book opens without a network, also after a restart', async ({}, info) => {
    test.skip(!process.env.E2E_PREVIEW, 'the service worker that keeps the app itself is only in the build')
    const open = () =>
      chromium.launchPersistentContext(info.outputPath('profile'), { baseURL: info.project.use.baseURL, viewport: { width: 400, height: 800 } })
    let context = await open()
    let page = context.pages()[0]
    await page.request.post('/login', { form: { password: E2E_PASSWORD } })
    await page.goto('/')
    await page.evaluate(() => navigator.serviceWorker.ready)
    await page.setInputFiles('[data-testid=book-input]', fixture('pages.pdf'))
    await expect(page.locator('.reader-foot .muted')).toContainText('Seite 1 /')
    await context.close()

    context = await open()
    page = context.pages()[0]
    await context.setOffline(true)
    await page.goto('/')
    await expect(page.locator('.book-title')).toHaveCount(1)
    await expect(page.locator('.book')).not.toContainText('Datei fehlt')
    await page.locator('.book-open').click()
    await expect(page.locator('.reader-foot .muted')).toContainText('Seite 1 /')
    await bookFrame(page, 'The story goes on and on.')
    await context.close()
  })

  test('reading does not write the book again: it takes the same space after many pages', async ({}, info) => {
    const profile = info.outputPath('profile')
    const size = statSync(fixture('pages.pdf')).size
    /** how many copies of the book are on the disk */
    const copies = () => blobFiles(profile).filter(f => statSync(f).size === size).length
    const { context, page } = await launch(profile)
    await page.goto('/')
    await page.setInputFiles('[data-testid=book-input]', fixture('pages.pdf'))
    const label = page.locator('.reader-foot .muted')
    await expect(label).toContainText('Seite 1 /')
    await expect.poll(copies).toBe(1)
    for (let round = 0; round < 3; round++) {
      await page.keyboard.press('ArrowRight')
      await expect(label).toContainText('Seite 2 /')
      await page.waitForTimeout(1200) // the reader saves the position after a pause
      await page.keyboard.press('ArrowLeft')
      await expect(label).toContainText('Seite 1 /')
      await page.waitForTimeout(1200)
      await page.reload()
      await expect(label).toContainText('Seite 1 /')
    }
    expect(copies()).toBe(1)
    await context.close()
  })
})
