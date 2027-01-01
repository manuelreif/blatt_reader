/** Pixels as in ImageData: red, green, blue and opacity of each, row by row. */
export interface Pixels {
  data: ArrayLike<number>
  width: number
  height: number
}

/** The page is looked at from afar, in cells this many to a row: then lines of text are light grey. */
const COLUMNS = 40
/** Brightness (0 black to 255 white) below which a whole cell is dark: a picture or very large type, not text. */
const DARK = 110
/** How much more colour than the paper (strongest minus weakest of red, green and blue) a coloured cell has. */
const COLOURED = 40

/**
 * Whether a PDF's first page is only text, that is no cover: light paper with hardly any dark or coloured area.
 * When in doubt it is a picture.
 *
 * Tried on the first pages of 126 manuals and papers and on 170 book covers: pages of text (links, small logos
 * and thin drawings included) had at most 0.6 % dark cells, covers with a picture from 1.7 % dark or 4 % coloured
 * ones; no such cover was taken for text.
 */
export function isTextPage({ data, width, height }: Pixels): boolean {
  const columns = Math.min(COLUMNS, width)
  const rows = Math.max(1, Math.round((height * columns) / width))
  const sums = Array.from({ length: columns * rows }, () => [0, 0, 0, 0])
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const sum = sums[Math.floor((y * rows) / height) * columns + Math.floor((x * columns) / width)]
      const at = (y * width + x) * 4
      for (let i = 0; i < 3; i++) sum[i] += data[at + i]
      sum[3]++
    }
  const cells = sums
    .filter(sum => sum[3])
    .map(([r, g, b, n]) => ({
      light: (0.299 * r + 0.587 * g + 0.114 * b) / n,
      colour: (Math.max(r, g, b) - Math.min(r, g, b)) / n,
    }))
    .sort((a, b) => b.light - a.light)
  // what is between the lines and around them: even a page full of text has a tenth of it
  const paper = cells[Math.floor(cells.length / 10)]
  const share = (test: (cell: (typeof cells)[number]) => boolean) => cells.filter(test).length / cells.length
  return (
    paper.light > 220 &&
    paper.colour < 30 &&
    share(c => c.light < DARK) < 0.01 &&
    share(c => c.colour > paper.colour + COLOURED) < 0.03
  )
}
