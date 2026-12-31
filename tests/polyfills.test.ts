// public/compat/polyfills.mjs: what older iPads lack for PDF.js. Node has (almost) everything, so the
// built-in versions are taken away first and put back afterwards.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const iterators = Object.getPrototypeOf(Object.getPrototypeOf([][Symbol.iterator]()))
const REMOVED: [object, PropertyKey][] = [
  [Map.prototype, 'getOrInsert'],
  [Map.prototype, 'getOrInsertComputed'],
  [WeakMap.prototype, 'getOrInsertComputed'],
  [ReadableStream.prototype, Symbol.asyncIterator],
  [iterators, 'find'],
  [iterators, 'some'],
  [Promise, 'try'],
  [Uint8Array.prototype, 'toHex'],
  [Uint8Array.prototype, 'toBase64'],
  [Uint8Array, 'fromBase64'],
  [URL, 'parse'],
  [Response.prototype, 'bytes'],
]
const native = REMOVED.map(([o, k]) => Object.getOwnPropertyDescriptor(o, k))
const load = () => {
  vi.resetModules()
  return import('../public/compat/polyfills.mjs')
}

beforeAll(async () => {
  for (const [o, k] of REMOVED) Reflect.deleteProperty(o, k)
  await load()
})
afterAll(() => {
  REMOVED.forEach(([o, k], i) => {
    Reflect.deleteProperty(o, k)
    if (native[i]) Object.defineProperty(o, k, native[i])
  })
})

// newer than TypeScript's ES2023 library
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const any = (x: unknown) => x as any

describe('polyfills for older WebKit', () => {
  it('adds everything that was missing, not enumerable', () => {
    for (const [o, k] of REMOVED) {
      expect(k in o, String(k)).toBe(true)
      expect(Object.getOwnPropertyDescriptor(o, k)?.enumerable, String(k)).toBe(false)
    }
  })

  it('leaves what the browser has', async () => {
    const own = () => 'native'
    Object.defineProperty(Map.prototype, 'getOrInsertComputed', { value: own, configurable: true, writable: true })
    await load()
    expect(any(Map.prototype).getOrInsertComputed).toBe(own)
    Reflect.deleteProperty(Map.prototype, 'getOrInsertComputed')
    await load()
  })

  it('getOrInsertComputed computes once, also for a stored undefined', () => {
    for (const map of [new Map<object, unknown>(), new WeakMap<object, unknown>()]) {
      const key = {}
      const compute = vi.fn(() => undefined)
      expect(any(map).getOrInsertComputed(key, compute)).toBeUndefined()
      expect(any(map).getOrInsertComputed(key, compute)).toBeUndefined()
      expect(compute).toHaveBeenCalledExactlyOnceWith(key)
    }
    const m = new Map([['a', 1]])
    expect(any(m).getOrInsert('a', 2)).toBe(1)
    expect(any(m).getOrInsert('b', 2)).toBe(2)
  })

  it('reads a stream with for await; leaving early cancels it, an error comes through', async () => {
    const cancel = vi.fn()
    const stream = () => new ReadableStream<number>({ start: c => [1, 2, 3].forEach(n => c.enqueue(n)), cancel })
    const closed = new ReadableStream<number>({ start: c => (c.enqueue(1), c.enqueue(2), c.close()) })
    const got: number[] = []
    for await (const n of any(closed)) got.push(n)
    expect(got).toEqual([1, 2])
    expect(closed.locked).toBe(false)

    const left = stream()
    for await (const n of any(left)) if (n === 2) break
    expect(cancel).toHaveBeenCalledOnce()
    expect(left.locked).toBe(false)

    const broken = new ReadableStream({ start: c => c.error(new Error('kaputt')) })
    await expect((async () => { for await (const _ of any(broken)) void _ })()).rejects.toThrow('kaputt')
  })

  it('find and some work on the iterators of maps and sets', () => {
    const readers = new Map([[{ begin: 0 }, 1], [{ begin: 7 }, 2]])
    expect(any(readers.keys()).find((r: { begin: number }) => r.begin === 7)).toEqual({ begin: 7 })
    expect(any(readers.keys()).find(() => false)).toBeUndefined()
    expect(any(readers.values()).some((n: number) => n > 1)).toBe(true)
    expect(any(new Set().values()).some(() => true)).toBe(false)
  })

  it('Promise.try passes arguments and turns a throw into a rejection', async () => {
    await expect(any(Promise).try((a: number, b: number) => a + b, 1, 2)).resolves.toBe(3)
    await expect(any(Promise).try(() => { throw new Error('nein') })).rejects.toThrow('nein')
  })

  it('bytes: hex, base64 (also long), Response.bytes', async () => {
    expect(any(new Uint8Array([0, 15, 255])).toHex()).toBe('000fff')
    const long = Uint8Array.from({ length: 100_000 }, (_, i) => i % 256)
    const text = any(long).toBase64() as string
    expect(text).toBe(Buffer.from(long).toString('base64'))
    expect(any(Uint8Array).fromBase64(text)).toEqual(long)
    expect(await any(new Response('hi')).bytes()).toEqual(new Uint8Array([104, 105]))
  })

  it('URL.parse gives null instead of throwing', () => {
    expect(any(URL).parse('b', 'https://example.org/a')?.href).toBe('https://example.org/b')
    expect(any(URL).parse('not a url')).toBeNull()
  })
})
