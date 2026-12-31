// The two handles at the start and end of the touch selection. Only a picture: they take no
// touches, the finger reaches the book below them, where attachReaderHandlers (edgeAt) notices
// that it rests on an end of the active selection and drags that end.
import { useEffect, useState } from 'react'
import { outerRect, type Box } from './selection'

interface Point {
  x: number
  y: number
}

/** where the handles go, in the coordinates of the app window; null if the range is not laid out */
function handlePoints(doc: Document, range: Range): { start: Point; end: Point } | null {
  const lines = Array.from(range.getClientRects()).filter(r => r.width > 0 && r.height > 0)
  if (!lines.length || !doc.defaultView) return null
  const first: Box = outerRect(doc, lines[0])
  const last: Box = outerRect(doc, lines[lines.length - 1])
  return { start: { x: first.left, y: first.bottom }, end: { x: last.right, y: last.bottom } }
}

export function SelectionHandles({ doc, range, tick }: { doc: Document; range: Range; tick?: unknown }) {
  const [points, setPoints] = useState(() => handlePoints(doc, range))

  useEffect(() => {
    let frame = 0
    const update = () => {
      frame = 0
      setPoints(handlePoints(doc, range))
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    // page turns and zoom move the text; foliate scrolls its container without telling the window
    const win = doc.defaultView
    window.addEventListener('resize', schedule)
    window.visualViewport?.addEventListener('resize', schedule)
    win?.addEventListener('resize', schedule)
    doc.addEventListener('scroll', schedule, true)
    const later = setTimeout(schedule, 350) // after foliate's page-turn animation
    return () => {
      if (frame) cancelAnimationFrame(frame)
      clearTimeout(later)
      window.removeEventListener('resize', schedule)
      window.visualViewport?.removeEventListener('resize', schedule)
      win?.removeEventListener('resize', schedule)
      doc.removeEventListener('scroll', schedule, true)
    }
  }, [doc, range, tick])

  if (!points) return null
  // not innerWidth/innerHeight: zoomed in on iPad and iPhone they are only the part on screen, while the
  // points (and .selection-handles, position: fixed) count from the whole layout viewport
  const { clientWidth, clientHeight } = document.documentElement
  const inView = (p: Point) => p.x >= 0 && p.x <= clientWidth && p.y >= 0 && p.y <= clientHeight
  return (
    <div className="selection-handles" aria-hidden data-testid="selection-handles">
      {inView(points.start) && (
        <span className="selection-handle start" style={{ left: points.start.x, top: points.start.y }} />
      )}
      {inView(points.end) && <span className="selection-handle end" style={{ left: points.end.x, top: points.end.y }} />}
    </div>
  )
}
