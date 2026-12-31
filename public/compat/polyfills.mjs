// Newer JavaScript that PDF.js (public/foliate-js/vendor/pdfjs) and foliate-js use and older browsers
// lack. It matters on iPads and iPhones: every browser there is WebKit in the version of iOS, and PDF.js 5.5
// opened no PDF before 26.2 ("getOrInsertComputed is not a function"). Lowest version meant: iOS 17.4.
//
// Plain module in public/, not part of the bundle: the page loads it before foliate-js
// (src/reader/foliate.ts) and PDF.js's worker does too (pdf.worker.mjs), as a worker has its own globals.
// Only what is missing is added. After an update of PDF.js, `npm run e2e:ipad` shows what is new.

/** Adds a method the way built-in ones are (not enumerable), unless the browser has it. */
function add(target, name, value) {
  if (target && !(name in target)) Object.defineProperty(target, name, { value, writable: true, configurable: true, enumerable: false })
}

// Safari 26.2
for (const C of [Map, WeakMap]) {
  add(C.prototype, 'getOrInsert', function getOrInsert(key, value) {
    if (!this.has(key)) this.set(key, value)
    return this.get(key)
  })
  add(C.prototype, 'getOrInsertComputed', function getOrInsertComputed(key, compute) {
    if (!this.has(key)) this.set(key, compute(key))
    return this.get(key)
  })
}

// Safari 27: `for await (const chunk of stream)`
if (typeof ReadableStream !== 'undefined')
  add(ReadableStream.prototype, Symbol.asyncIterator, async function* values() {
    const reader = this.getReader()
    let done = false
    try {
      for (;;) {
        const next = await reader.read()
        done = next.done
        if (done) return
        yield next.value
      }
    } catch (e) {
      done = true // the stream failed: nothing left to cancel
      throw e
    } finally {
      // left early (break): the rest is not wanted
      if (!done) await reader.cancel()
      reader.releaseLock()
    }
  })

// Safari 18.4: the iterator helpers PDF.js uses, on the prototype all built-in iterators share
const IteratorPrototype = Object.getPrototypeOf(Object.getPrototypeOf([][Symbol.iterator]()))
add(IteratorPrototype, 'find', function find(test) {
  let i = 0
  for (const x of this) if (test(x, i++)) return x
  return undefined
})
add(IteratorPrototype, 'some', function some(test) {
  let i = 0
  for (const x of this) if (test(x, i++)) return true
  return false
})

// Safari 18.2
add(Promise, 'try', function promiseTry(fn, ...args) {
  return new this(resolve => resolve(fn(...args)))
})
add(Uint8Array.prototype, 'toHex', function toHex() {
  return Array.from(this, b => b.toString(16).padStart(2, '0')).join('')
})
add(Uint8Array.prototype, 'toBase64', function toBase64() {
  let binary = ''
  // in pieces: fromCharCode takes only so many arguments
  for (let i = 0; i < this.length; i += 0x8000) binary += String.fromCharCode(...this.subarray(i, i + 0x8000))
  return btoa(binary)
})
add(Uint8Array, 'fromBase64', text => Uint8Array.from(atob(text), c => c.charCodeAt(0)))

// Safari 18.0
add(URL, 'parse', (url, base) => {
  try {
    return new URL(url, base)
  } catch {
    return null
  }
})
if (typeof Response !== 'undefined')
  add(Response.prototype, 'bytes', async function bytes() {
    return new Uint8Array(await this.arrayBuffer())
  })
