import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The manifest is written by vite-plugin-pwa from vite.config.ts; this checks the parts the install
// dialog depends on against the files in public/ (a missing or resized screenshot only shows on a phone).
const config = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8')
const auth = readFileSync(new URL('../server/auth.ts', import.meta.url), 'utf8')

/** width × height of a baseline or progressive JPEG */
function jpegSize(bytes: Buffer): string {
  let i = 2
  while (i < bytes.length) {
    const marker = bytes[i + 1]
    const length = bytes.readUInt16BE(i + 2)
    if (marker >= 0xc0 && marker <= 0xc3) return `${bytes.readUInt16BE(i + 7)}x${bytes.readUInt16BE(i + 5)}`
    i += 2 + length
  }
  throw new Error('no SOF marker')
}

describe('manifest', () => {
  it('keeps the identity of installed apps', () => {
    expect(config).toMatch(/id: '\/'/)
    expect(config).toMatch(/start_url: '\/'/)
  })

  const shots = [...config.matchAll(/src: '(screenshots\/[^']+)',\s*sizes: '(\d+x\d+)'/g)].map(m => ({ src: m[1], sizes: m[2] }))

  it('lists screenshots that exist in public/ with their real size', () => {
    expect(shots.length).toBeGreaterThanOrEqual(2)
    for (const { src, sizes } of shots)
      expect(jpegSize(readFileSync(new URL(`../public/${src}`, import.meta.url))), src).toBe(sizes)
  })

  it('lets the browser fetch the screenshots without a session (private edition)', () => {
    for (const { src } of shots) expect(auth, src).toContain(`'/${src}'`)
  })
})
