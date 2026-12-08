// The public edition (src/edition.ts): `E2E_EDITION=public npm run e2e`, against the production build
// with `npm run build:public && E2E_PREVIEW=1 E2E_EDITION=public npm run e2e`. The private edition's
// tests (password gate, folder sync …) are in app.spec.ts.
import { expect, test } from '@playwright/test'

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
