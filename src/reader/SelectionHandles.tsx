// The two handles at the start and end of the touch selection. Only a picture: they take no
// touches, the finger reaches the book below them, where attachReaderHandlers (edgeAt) notices
// that it rests on an end of the active selection and drags that end.
import { useLayoutEffect, useRef, useState } from 'react'
import { layoutBox } from '../util/visualViewport'
import { outerRect } from './selection'

interface Point {
  x: number
  y: number
}
interface Points {
  start: Point | null
  end: Point | null
}
const NONE: Points = { start: null, end: null }

/** where the handles go in their `layer`; null for an end that is not laid out or outside the reading `area` */
function handlePoints(doc: Document, range: Range, area: Element, layer: Element): Points {
  const lines = Array.from(range.getClientRects()).filter(r => r.width > 0 && r.height > 0)
  if (!lines.length || !doc.defaultView) return NONE
  const view = area.getBoundingClientRect()
  const corner = (line: DOMRect, side: 'left' | 'right'): Point | null => {
    const box = outerRect(doc, line)
    // (a pixel more for rounding)
    const inView =
      box[side] >= view.left - 1 && box[side] <= view.right + 1 && box.bottom >= view.top - 1 && box.bottom <= view.bottom + 1
    if (!inView) return null
    const placed = layoutBox(box, layer)
    return { x: placed[side], y: placed.bottom }
  }
  return { start: corner(lines[0], 'left'), end: corner(lines[lines.length - 1], 'right') }
}

/** `scroller`: foliate's renderer, the reading area; it tells when the text below the handles moves */
export function SelectionHandles({ doc, range, scroller, tick }: { doc: Document; range: Range; scroller: HTMLElement; tick?: unknown }) {
  const layer = useRef<HTMLDivElement>(null)
  const [points, setPoints] = useState(NONE)

  useLayoutEffect(() => {
    let frame = 0
    const update = () => {
      frame = 0
      if (layer.current) setPoints(handlePoints(doc, range, scroller, layer.current))
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    // page turns, zoom and scrolling move the text. Pages scroll outside the book document: a PDF larger than
    // the reading area in the renderer itself, and the one for EPUBs passes the event on; inside the document
    // only a block of its own can (code, a wide table)
    const win = doc.defaultView
    window.addEventListener('resize', schedule)
    window.visualViewport?.addEventListener('resize', schedule)
    win?.addEventListener('resize', schedule)
    scroller.addEventListener('scroll', schedule)
    doc.addEventListener('scroll', schedule, true)
    const later = setTimeout(schedule, 350) // after foliate's page-turn animation
    return () => {
      if (frame) cancelAnimationFrame(frame)
      clearTimeout(later)
      window.removeEventListener('resize', schedule)
      window.visualViewport?.removeEventListener('resize', schedule)
      win?.removeEventListener('resize', schedule)
      scroller.removeEventListener('scroll', schedule)
      doc.removeEventListener('scroll', schedule, true)
    }
  }, [doc, range, scroller, tick])

  return (
    <div className="selection-handles" ref={layer} aria-hidden data-testid="selection-handles">
      {points.start && <span className="selection-handle start" style={{ left: points.start.x, top: points.start.y }} />}
      {points.end && <span className="selection-handle end" style={{ left: points.end.x, top: points.end.y }} />}
    </div>
  )
}
