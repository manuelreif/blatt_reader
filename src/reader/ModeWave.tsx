import { useEffect, type AnimationEvent } from 'react'
import { ModeIcon } from './ModeIcon'
import { modeInfo, type ReaderMode } from './modes'

export interface WaveRun {
  mode: ReaderMode
  /** counts the switches: as React key it restarts the animation on a quick second switch */
  n: number
}

/** longer than the animation (styles.css: mode-wave-sweep): unmounts it if animationend never comes */
const FALLBACK_MS = 2000

/**
 * A wave sweeping across the reader on a mode switch, with the mode's name on it. Only a picture:
 * touches go through to the book. Lives in .overlay-layer so it fits the screen when pinch-zoomed.
 * The host stays mounted so screen readers announce the new mode (live region).
 */
export function ModeWave({ run, onDone }: { run: WaveRun | null; onDone: () => void }) {
  return (
    <div className="mode-wave-host" role="status" aria-live="polite">
      {run && <Wave key={run.n} mode={run.mode} onDone={onDone} />}
    </div>
  )
}

function Wave({ mode, onDone }: { mode: ReaderMode; onDone: () => void }) {
  const info = modeInfo(mode)

  useEffect(() => {
    const t = setTimeout(onDone, FALLBACK_MS)
    return () => clearTimeout(t)
  }, [onDone])

  const end = (e: AnimationEvent) => {
    // the sweep, or with reduced motion the fade of the label, ends the wave
    if (e.animationName === 'mode-wave-sweep' || e.animationName === 'mode-wave-fade') onDone()
  }

  return (
    <div className="mode-wave" data-mode={mode} data-testid="mode-wave" onAnimationEnd={end}>
      <div className="mode-wave-track">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id="mode-wave-fill" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="var(--wave-color)" stopOpacity="0.1" />
              <stop offset="0.65" stopColor="var(--wave-color)" stopOpacity="0.34" />
              <stop offset="1" stopColor="var(--wave-color)" stopOpacity="0.6" />
            </linearGradient>
          </defs>
          {/* a thinner, paler wave trailing behind */}
          <path
            className="mode-wave-trail"
            d="M2 0C-4 17 10 33 4 50S-2 83 4 100L13 100C19 83 6 67 13 50S21 17 13 0Z"
          />
          <path
            fill="url(#mode-wave-fill)"
            d="M20 0C8 17 28 33 16 50S6 83 18 100L80 100C92 83 72 67 84 50S94 17 82 0Z"
          />
          {/* the crest along the leading edge */}
          <path className="mode-wave-crest" d="M80 100C92 83 72 67 84 50S94 17 82 0" />
        </svg>
      </div>
      <div className="mode-wave-label">
        <span className="mode-wave-title">
          <ModeIcon mode={mode} />
          {info.title}
        </span>
        <span className="mode-wave-hint">{info.hint}</span>
      </div>
    </div>
  )
}
