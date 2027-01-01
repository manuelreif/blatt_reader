// Thin typed wrapper around foliate-js (public/foliate-js, git submodule).
// foliate-js is loaded unbundled as native ES modules: its PDF adapter locates
// PDF.js via import.meta.url, which bundling would break.

export interface TocItem {
  label: string
  href: string
  subitems?: TocItem[] | null
}

export interface FoliateBook {
  metadata?: { title?: unknown; author?: unknown; language?: unknown }
  toc?: TocItem[]
  sections: unknown[]
  dir?: string
  rendition?: { layout?: string; spread?: string }
  getCover?(): Promise<Blob | null>
  destroy?(): void
}

export interface RelocateDetail {
  fraction?: number
  section?: { current: number; total: number }
  location?: { current: number; next: number; total: number }
  tocItem?: { label?: string; href?: string } | null
  pageItem?: { label?: string } | null
  cfi: string
  range?: Range
}

export interface FoliateRenderer extends HTMLElement {
  setStyles?(css: string): void
  getContents(): { doc: Document; index: number }[]
}

export interface FoliateView extends HTMLElement {
  book: FoliateBook
  renderer: FoliateRenderer
  isFixedLayout: boolean
  lastLocation: RelocateDetail | null
  open(book: Blob | File | string | FoliateBook): Promise<void>
  close(): void
  init(opts: { lastLocation?: string | null; showTextStart?: boolean }): Promise<void>
  goTo(target: string | number): Promise<unknown>
  goToFraction(frac: number): Promise<void>
  prev(): Promise<void>
  next(): Promise<void>
  goLeft(): Promise<void>
  goRight(): Promise<void>
  getCFI(index: number, range?: Range): string
  deselect(): void
}

interface FoliateModule {
  makeBook(file: File | Blob): Promise<FoliateBook>
}

let mod: Promise<FoliateModule> | null = null
let pdfReady: Promise<void> | null = null

// absolute URL: in dev, Vite appends "?import" to relative dynamic imports,
// which breaks serving the file from public/
const publicUrl = (path: string) => new URL(`${import.meta.env.BASE_URL}${path}`, location.href).href
const importPublic = (path: string): Promise<unknown> => import(/* @vite-ignore */ publicUrl(path))

export function loadFoliate(): Promise<FoliateModule> {
  mod ??= load()
  return mod
}

async function load(): Promise<FoliateModule> {
  // first: foliate-js and PDF.js use JavaScript that older browsers lack (every browser on an older iPad)
  await importPublic('compat/polyfills.mjs')
  const { makeBook } = (await importPublic('foliate-js/view.js')) as FoliateModule
  return {
    async makeBook(file) {
      if (await isPdf(file)) await preparePdf()
      return makeBook(file)
    },
  }
}

/** like foliate-js decides it: by the content, not by the name */
const isPdf = async (file: Blob) => (await file.slice(0, 5).text()) === '%PDF-'

/**
 * Points PDF.js to a worker that has the missing JavaScript too (public/compat/pdf.worker.mjs).
 * foliate's PDF adapter sets the worker when it loads, so it is loaded here, before foliate does it.
 */
function preparePdf(): Promise<void> {
  // one import for all callers: pdf.js waits at its top level, and WebKit lets a second import() of such a
  // module through before it is ready ("Cannot access uninitialized variable")
  pdfReady ??= importPublic('foliate-js/pdf.js').then(() => {
    const { pdfjsLib } = globalThis as unknown as { pdfjsLib: { GlobalWorkerOptions: { workerSrc: string } } }
    pdfjsLib.GlobalWorkerOptions.workerSrc = publicUrl('compat/pdf.worker.mjs')
  })
  return pdfReady
}

/**
 * Closes the book view and takes it out of the page. Call it while the view is still in there: foliate stops
 * watching the book text only if the text's iframe still has its document (ReaderView's layout effect).
 * Left while it opens, before the first page is there, foliate's paginator throws; in an effect's cleanup
 * that error would take the whole app down to a blank page.
 */
export function closeView(view: Pick<FoliateView, 'close' | 'remove'>) {
  try {
    view.close()
  } catch (e) {
    console.warn('closing the book view', e)
  }
  view.remove()
}

/** foliate metadata values can be strings, language maps or contributor objects. */
export function metaString(x: unknown): string {
  if (!x) return ''
  if (typeof x === 'string') return x
  if (Array.isArray(x)) return x.map(metaString).filter(Boolean).join(', ')
  if (typeof x === 'object') {
    const o = x as Record<string, unknown>
    if ('name' in o) return metaString(o.name)
    const first = Object.values(o)[0]
    return metaString(first)
  }
  return String(x)
}

export function flattenToc(items: TocItem[] | undefined, depth = 0): { label: string; href: string; depth: number }[] {
  if (!items) return []
  return items.flatMap(i => [
    { label: i.label?.trim() || '…', href: i.href, depth },
    ...flattenToc(i.subitems ?? undefined, depth + 1),
  ])
}
