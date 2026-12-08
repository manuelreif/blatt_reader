// Takes the screenshots of the install dialog (see playwright.config.ts here) into public/screenshots/.
// The book is the opening of Jane Austen's "Pride and Prejudice" (1813, public domain). DeepL is stubbed
// with the translations it gives for these words; the dictionary entries are the real offline ones.
import { expect, test, type Browser, type Page } from '@playwright/test'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { makeEpub } from '../../e2e/epub.mjs'
import { bookFrame, clickWord } from '../../e2e/helpers'

const root = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url))
const OUT = root('public/screenshots')
const BOOK = root('test-results/pride-and-prejudice.epub')

const CHAPTER = `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en" lang="en">
<head><title>Chapter 1</title></head>
<body>
<h1>Chapter 1</h1>
<p>It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.</p>
<p>However little known the feelings or views of such a man may be on his first entering a neighbourhood, this truth is so well fixed in the minds of the surrounding families, that he is considered the rightful property of some one or other of their daughters.</p>
<p>“My dear Mr. Bennet,” said his lady to him one day, “have you heard that Netherfield Park is let at last?”</p>
<p>Mr. Bennet replied that he had not.</p>
<p>“But it is,” returned she; “for Mrs. Long has just been here, and she told me all about it.”</p>
<p>Mr. Bennet made no answer.</p>
<p>“Do you not want to know who has taken it?” cried his wife impatiently.</p>
<p>“You want to tell me, and I have no objection to hearing it.”</p>
<p>This was invitation enough.</p>
</body>
</html>`

/** what DeepL answers for these words in their sentence */
const DEEPL: Record<string, string> = { fortune: 'Vermögen' }

async function prepare(browser: Browser, size: { width: number; height: number }, scale: number, mobile: boolean) {
  const context = await browser.newContext({
    viewport: size,
    deviceScaleFactor: scale,
    isMobile: mobile,
    hasTouch: mobile,
    colorScheme: 'light',
    serviceWorkers: 'block',
  })
  const page = await context.newPage()
  await page.route('**/api/translate', async route => {
    const { text } = route.request().postDataJSON() as { text: string }
    await route.fulfill({ json: { translation: DEEPL[text] ?? text, billedCharacters: text.length, keySource: 'own' } })
  })
  await page.goto('/')
  await page.getByTestId('setup-skip').click()
  await expect(page.getByRole('heading', { name: 'Bibliothek' })).toBeVisible()
  await page.goto('/#/settings/deepl')
  await page.getByTestId('deepl-key').fill('screenshot-key:fx')
  await page.goto('/')
  await page.setInputFiles('[data-testid=book-input]', BOOK)
  await expect(page).toHaveURL(/#\/read\//)
  return { page, close: () => context.close() }
}

/** taps a word and asks DeepL */
async function lookUp(page: Page, word: string) {
  const frame = await bookFrame(page, 'universally acknowledged')
  await clickWord(page, frame, word)
  await page.getByTestId('deepl-request').click()
  await expect(page.getByTestId('translation-input')).toHaveValue(DEEPL[word])
}

async function shot(page: Page, name: string) {
  await page.waitForTimeout(400) // sheet animation
  await page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 82 })
}

test.beforeAll(() => {
  if (!existsSync(root('public/dict/en-de/index.json'))) throw new Error('Wörterbuch fehlt: erst npm run build:dict')
  mkdirSync(OUT, { recursive: true })
  mkdirSync(root('test-results'), { recursive: true })
  writeFileSync(BOOK, makeEpub('Pride and Prejudice', CHAPTER, 'Jane Austen'))
})

test('narrow (phone): look-up and quiz', async ({ browser }) => {
  const { page, close } = await prepare(browser, { width: 360, height: 640 }, 2, true)
  await lookUp(page, 'fortune')
  await shot(page, 'narrow-1')
  await page.getByTestId('save-term').click()
  await expect(page.getByTestId('saved-state')).toBeVisible()
  await page.goto('/#/quiz')
  await page.getByTestId('reveal').click()
  await shot(page, 'narrow-2')
  await close()
})

test('wide (computer): reading with the look-up', async ({ browser }) => {
  const { page, close } = await prepare(browser, { width: 1280, height: 720 }, 1.5, false)
  await lookUp(page, 'fortune')
  await shot(page, 'wide-1')
  await close()
})
