// The public edition (src/edition.ts): `E2E_EDITION=public npm run e2e`, against the production build
// with `npm run build:public && E2E_PREVIEW=1 E2E_EDITION=public npm run e2e`. The private edition's
// tests (password gate, folder sync …) are in app.spec.ts.
import { expect, test } from '@playwright/test'
import { bookFrame, clickWord, fixture } from './helpers'

test('opens without a password', async ({ page }) => {
  const response = await page.goto('/')
  expect(response?.status()).toBe(200)
  expect(page.url()).not.toContain('/login')
  await expect(page.getByRole('heading', { name: 'Bibliothek' })).toBeVisible()
})

test('the DeepL proxy never uses a server key: without an own key it asks for one', async ({ request }) => {
  const res = await request.post('/api/translate', { data: { text: 'bank', context: 'the river bank' } })
  expect(res.status()).toBe(403)
  expect(((await res.json()) as { error: string }).error).toContain('eigenen DeepL-Key')
})

test('Google Drive stays hidden until the picker mode exists', async ({ page }) => {
  await page.goto('/#/settings')
  await expect(page.getByRole('heading', { name: 'Google Drive' })).toBeVisible()
  await expect(page.getByText('Mit Google verbinden')).toHaveCount(0)
})

test('without an own DeepL key the popups offer to enter one; with a key DeepL works', async ({ page }) => {
  const sent: (string | undefined)[] = []
  await page.route('**/api/translate', async route => {
    sent.push(route.request().headers()['x-deepl-key'])
    await route.fulfill({ json: { translation: 'Schätzer', billedCharacters: 9, keySource: 'own' } })
  })
  await page.goto('/')
  await page.setInputFiles('[data-testid=book-input]', fixture('sample.epub'))
  await expect(page).toHaveURL(/#\/read\//)
  const frame = await bookFrame(page, 'unbiased estimator')
  await clickWord(page, frame, 'estimator', 1)
  const sheet = page.getByTestId('lookup-sheet')
  await expect(sheet).toContainText('Schätzfunktion') // the offline dictionary works without any key
  await expect(page.getByTestId('deepl-request')).toHaveCount(0)
  const link = page.getByTestId('deepl-nokey')
  await expect(link).toHaveText('DeepL-Key eintragen')
  expect(sent).toEqual([]) // nothing went to the server

  await link.click()
  await expect(page).toHaveURL(/#\/settings\/deepl$/)
  await expect(page.getByRole('heading', { name: 'Übersetzung' })).toBeInViewport()
  await expect(page.getByTestId('deepl-test')).toBeDisabled()
  // the public edition has no app token and no server key
  await expect(page.getByText('App-Token')).toHaveCount(0)
  await expect(page.getByTestId('deepl-key')).toHaveAttribute('placeholder', /:fx/)
  await page.getByTestId('deepl-key').fill('1234abcd-ef:fx')
  await page.getByTestId('deepl-test').click()
  await expect(page.getByText('OK: „bank“ → „Schätzer“')).toBeVisible()
  expect(sent).toEqual(['1234abcd-ef:fx'])

  await page.goBack() // back into the book
  await expect(page).toHaveURL(/#\/read\//)
  const again = await bookFrame(page, 'unbiased estimator')
  await clickWord(page, again, 'estimator', 1)
  await page.getByTestId('deepl-request').click()
  await expect(page.getByTestId('translation-input')).toHaveValue('Schätzer')
})
