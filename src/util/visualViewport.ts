// Mirrors the visual viewport (the part of the page on screen when pinch-zoomed, or above the
// on-screen keyboard) into CSS variables, so overlays like the reader's sheets can stay in view
// at their normal size (.overlay-layer in styles.css).

const VARS = ['--vv-left', '--vv-top', '--vv-width', '--vv-height', '--vv-scale'] as const

/** Keeps the --vv-* variables on `root` up to date; returns a function that stops and removes them. */
export function trackVisualViewport(
  root: HTMLElement = document.documentElement,
  vv: VisualViewport | null | undefined = globalThis.visualViewport,
): () => void {
  if (!vv) return () => {}
  let frame = 0
  const update = () => {
    frame = 0
    root.style.setProperty('--vv-left', `${vv.offsetLeft}px`)
    root.style.setProperty('--vv-top', `${vv.offsetTop}px`)
    root.style.setProperty('--vv-width', `${vv.width}px`)
    root.style.setProperty('--vv-height', `${vv.height}px`)
    root.style.setProperty('--vv-scale', String(vv.scale || 1))
  }
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update)
  }
  update()
  vv.addEventListener('resize', schedule)
  vv.addEventListener('scroll', schedule)
  return () => {
    if (frame) cancelAnimationFrame(frame)
    vv.removeEventListener('resize', schedule)
    vv.removeEventListener('scroll', schedule)
    for (const v of VARS) root.style.removeProperty(v)
  }
}

export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

/**
 * A box from getBoundingClientRect in the coordinates `position: fixed` uses, the layout viewport. Client
 * rects should count from there too, and do in Chrome; but WebKit (every browser on iPad and iPhone)
 * counts them from the part on screen once the page is pinch-zoomed. `fixed`, an element with
 * `position: fixed; inset: 0`, is measured the same way, so the distance to it is right in both.
 */
export function layoutBox(box: Box, fixed: Element): Box {
  const origin = fixed.getBoundingClientRect()
  return {
    left: box.left - origin.left,
    top: box.top - origin.top,
    right: box.right - origin.left,
    bottom: box.bottom - origin.top,
  }
}

/**
 * Where the sheets go for the text they belong to (its box in layout viewport coordinates, layoutBox): on
 * top when it is in the lower half of the part on screen, so they do not cover it, and at most as high
 * as the room left beside it (`room`, a fraction of the screen height: from 0.3 up to 0.55).
 */
export function sheetPlacement(
  box: { top: number; bottom: number },
  vv: { offsetTop: number; height: number } | null | undefined = globalThis.visualViewport,
): { top: boolean; room: number } {
  const offset = vv?.offsetTop ?? 0
  const height = vv?.height ?? globalThis.innerHeight ?? 0
  if (!(height > 0)) return { top: false, room: 0.55 }
  const top = (box.top + box.bottom) / 2 - offset > height / 2
  const free = top ? box.top - offset : offset + height - box.bottom
  return { top, room: Math.max(0.3, Math.min(0.55, (free - 12) / height)) }
}
