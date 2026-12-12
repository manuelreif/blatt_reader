import type { ReaderMode } from './modes'

/**
 * Line symbols of the reader bar (24×24, stroke 1.6, drawn with Codex in the style of the website's
 * symbols). The website draws the same mode paths (website/assets/style.css: read, translate-mode, mark):
 * change both together.
 */
const MODE_PATHS: Record<ReaderMode, string> = {
  read: 'M12 6c-2.5-1.6-5.5-2-9-1.5v14c3.5-.5 6.5-.1 9 1.5 2.5-1.6 5.5-2 9-1.5v-14c-3.5-.5-6.5-.1-9 1.5zM12 6v14',
  // the magnifier: the website's <circle cx=16 cy=15 r=4>, as a path
  translate: 'm3 12 4-9 4 9M4.2 9.5h5.6M19 18l2 2M20 15a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
  mark: 'm15 3 6 6-10 10-6-6zM5 13l-2 6h8M3 21h10',
}

/** vocabulary card: an "A" and two lines of translation on an index card */
const VOCAB_PATH =
  'M4.5 4h15A1.5 1.5 0 0 1 21 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5v-13A1.5 1.5 0 0 1 4.5 4zm1 12 3-8 3 8M6.4 13.5h4.2M14.5 10h3.5m-3.5 4h3.5'

function LineIcon({ d }: { d: string }) {
  return (
    <svg
      className="line-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={d} />
    </svg>
  )
}

export const ModeIcon = ({ mode }: { mode: ReaderMode }) => <LineIcon d={MODE_PATHS[mode]} />

export const VocabIcon = () => <LineIcon d={VOCAB_PATH} />
