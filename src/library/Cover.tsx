import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { Glyph } from '../brand/Logo'
import type { Book } from '../db/schema'
import { isTextPage } from './textPage'

/**
 * Whether a PDF's picture, its first page, is only text; by Book.id. Found out when the book is shown and kept
 * until the app is closed, because rows in `books` are never written again (ReadingState in schema.ts).
 */
const textPages = new Map<string, boolean>()

function showsText(img: HTMLImageElement): boolean {
  try {
    // large enough for lines of text, whatever size the page has
    const scale = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
    const context = canvas.getContext('2d')!
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(img, 0, 0, canvas.width, canvas.height)
    return isTextPage(context.getImageData(0, 0, canvas.width, canvas.height))
  } catch {
    return false // no memory for a canvas: the picture as it is
  }
}

/** For the size of the title (styles.css); words may break after a hyphen. */
const longestWord = (title: string) => Math.max(1, ...title.split(/[\s-]+/).map(word => word.length))

/** The book's picture, or a navy binding with its title: for books without one and for PDFs that start with text. */
export function Cover({ book }: { book: Book }) {
  const url = useMemo(() => (book.cover ? URL.createObjectURL(book.cover) : null), [book.cover])
  // the browser can lose the cover along with the book's file
  const [broken, setBroken] = useState('')
  const [text, setText] = useState(book.format === 'pdf' ? textPages.get(book.id) : false)
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url)
  }, [url])

  if (!url || broken === url || text)
    return (
      <div className="cover cover-placeholder" aria-hidden>
        <span className="cover-title" style={{ '--longest-word': longestWord(book.title) } as CSSProperties}>
          {book.title}
        </span>
        {book.author && <span className="cover-author">{book.author}</span>}
        <Glyph />
      </div>
    )
  return (
    <img
      src={url}
      alt=""
      // hidden until it is clear what the page shows: no white page flashes up before the binding
      className={text === undefined ? 'cover cover-undecided' : 'cover'}
      onLoad={e => {
        if (text !== undefined) return
        const found = showsText(e.currentTarget)
        textPages.set(book.id, found)
        setText(found)
      }}
      onError={() => setBroken(url)}
    />
  )
}
