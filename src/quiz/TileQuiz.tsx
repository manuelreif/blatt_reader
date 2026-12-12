import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { countDue, countPractice, loadQuizSession, nextDueAt, recordReview, undoReview, type QuizItem, type ReviewUndo } from '../db/repo'
import { db, type CardType } from '../db/schema'
import { syncDrive } from '../drive/driveSync'
import { getSettings } from '../settings/settings'
import { canSpeak, speak } from '../util/speech'
import { Back, BookPicker, QuizEnd, type EndInfo, type QuizMode } from './QuizParts'
import { Rating, type Grade } from './scheduler'
import { createTileDrag, nextRound, roundSize, zoneAt, type Point, type Zone } from './tiles'

/** Tiles show the English word; cloze sentences are too long for a tile. */
export const TILE_TYPES: CardType[] = ['en-de']

/** Answers after which a new round syncs with Google Drive (about one batch of the card quiz). */
const SYNC_EVERY = 20

/** How long "Runde n: …" shows before the next round; "Rückgängig" still works meanwhile. */
const ROUND_PAUSE_MS = 1000

const GRADE: Record<Zone, Grade> = { known: Rating.Good as Grade, unknown: Rating.Again as Grade }

/** One tile sorted in this round; `undo` arrives once the answer is written. */
interface Sorted {
  index: number
  item: QuizItem
  zone: Zone
  undo?: ReviewUndo
}

/** State for rendering plus a ref with the current value for event handlers. */
function useRefState<T>(initial: T): [T, (v: T) => void, { readonly current: T }] {
  const ref = useRef(initial)
  const [value, setValue] = useState(initial)
  const set = useCallback((v: T) => {
    ref.current = v
    setValue(v)
  }, [])
  return [value, set, ref]
}

function vibrate() {
  try {
    navigator.vibrate?.(10)
  } catch {
    // not allowed (no user gesture, iframe): no matter
  }
}

const count = (sorts: Sorted[], zone: Zone) => sorts.filter(s => s.zone === zone).length

function Tile({
  item,
  index,
  flipped,
  onFlip,
  onSort,
  onInfo,
  onOver,
  bar,
}: {
  item: QuizItem
  index: number
  flipped: boolean
  onFlip: () => void
  onSort: (z: Zone) => void
  onInfo: () => void
  onOver: (z: Zone | null) => void
  /** the zone bar's box, for the drop */
  bar: () => DOMRect | null
}) {
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef(createTileDrag())
  const over = useRef<Zone | null>(null)
  /** the press began on ✗, ⓘ or ✓: a tap there is that button, a drag still moves the tile */
  const action = useRef<string | null>(null)
  const { term } = item
  const word = item.form ?? term.lemma
  const act = (a: string) => (a === 'info' ? onInfo() : onSort(a as Zone))
  /**
   * The buttons act on a tap in onPointerUp: the tile captures the pointer (so that a drag can
   * start on them), and a captured pointer's click goes to the tile. Their own click is only
   * the keyboard's (detail 0), so nothing happens twice.
   */
  const keyClick = (a: string) => (e: ReactMouseEvent) => {
    if (e.detail === 0) act(a)
  }

  const point = (e: ReactPointerEvent): Point => ({ x: e.clientX, y: e.clientY })
  const zone = (p: Point) => {
    const r = bar()
    return r ? zoneAt(p, r) : null
  }
  const hover = (z: Zone | null) => {
    if (z === over.current) return
    over.current = z
    onOver(z)
  }
  const reset = () => {
    const el = ref.current
    if (el) {
      el.classList.remove('dragging')
      el.style.transform = ''
    }
    hover(null)
  }

  return (
    <div
      ref={ref}
      className={`tile${flipped ? ' flipped' : ''}`}
      role="button"
      tabIndex={0}
      aria-label={flipped ? `${word}: ${term.translation}` : word}
      data-index={index}
      data-testid="tile"
      onPointerDown={e => {
        if (e.button !== 0) return
        action.current = (e.target as HTMLElement).closest<HTMLElement>('button[data-action]')?.dataset.action ?? null
        drag.current.down(point(e))
        e.currentTarget.setPointerCapture?.(e.pointerId)
      }}
      onPointerMove={e => {
        const o = drag.current.move(point(e))
        const el = ref.current
        if (!o || !el) return
        el.classList.add('dragging')
        // straight on the element: no React render for every move
        el.style.transform = `translate(${o.dx}px, ${o.dy}px) scale(1.05)`
        hover(zone(point(e)))
      }}
      onPointerUp={e => {
        const result = drag.current.up(point(e))
        const z = result === 'drag' ? zone(point(e)) : null
        reset()
        if (result === 'tap') {
          if (action.current) act(action.current)
          else onFlip()
        } else if (z) onSort(z)
      }}
      onPointerCancel={() => {
        drag.current.cancel()
        reset()
      }}
      onContextMenu={e => e.preventDefault()}
      // the tile acts on pointerup; the click a browser sends after a tap would land on what that
      // opened (ⓘ: the sheet's backdrop, which closes it again)
      onTouchEnd={e => e.preventDefault()}
    >
      <div className="tile-inner">
        <div className="tile-face tile-front">
          <span className="tile-word" lang="en">
            {word}
          </span>
          {item.form && (
            <span className="tile-lemma muted" lang="en">
              ({term.lemma})
            </span>
          )}
        </div>
        <div className="tile-face tile-back" aria-hidden={!flipped}>
          <span className="tile-translation">{term.translation || '(keine Übersetzung)'}</span>
          {term.ipa && <span className="tile-ipa muted">{term.ipa}</span>}
          <div className="tile-actions">
            <button
              className="icon tile-no"
              title="Kenn ich nicht"
              aria-label="Kenn ich nicht"
              tabIndex={flipped ? 0 : -1}
              data-action="unknown"
              onClick={keyClick('unknown')}
              data-testid="tile-unknown"
            >
              ✗
            </button>
            <button
              className="icon"
              title="Mehr zum Wort"
              aria-label="Mehr zum Wort"
              tabIndex={flipped ? 0 : -1}
              data-action="info"
              onClick={keyClick('info')}
              data-testid="tile-info"
            >
              ⓘ
            </button>
            <button
              className="icon tile-yes"
              title="Kenn ich"
              aria-label="Kenn ich"
              tabIndex={flipped ? 0 : -1}
              data-action="known"
              onClick={keyClick('known')}
              data-testid="tile-known"
            >
              ✓
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

/** Everything about one word, as on the back of a quiz card. */
function InfoSheet({ item, onClose }: { item: QuizItem; onClose: () => void }) {
  return (
    <>
      <div className="tile-sheet-backdrop" onClick={onClose} />
      <aside className="sheet tile-sheet" role="dialog" aria-label="Wort" data-testid="tile-sheet">
        <div className="sheet-head">
          <div>
            <span className="sheet-word">{item.form ?? item.term.lemma}</span>
            {item.form && <span className="muted"> ({item.term.lemma})</span>}
            {canSpeak() && (
              <button className="icon" title="Vorlesen" onClick={() => speak(item.form ?? item.term.lemma)}>
                🔊
              </button>
            )}
          </div>
          <button className="icon" title="Schließen (Esc)" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="sheet-body">
          <Back item={item} />
        </div>
      </aside>
    </>
  )
}

/**
 * The words of a round as tiles: a tap flips one to show the translation, a drag (or ✗ / ✓ on the
 * back) sorts it into "Kenn ich nicht" (= "Falsch") or "Kenn ich" (= "Richtig, schnell"). Each
 * answer is written at once; "Rückgängig" takes back the answers of the round until it is over.
 * The next round starts by itself, with the words not known in this one and fresh ones; the cards
 * come in the order of the card quiz (due, new, then "Weiter üben" without end).
 */
export function TileQuiz({ bookId, switcher, onCards }: { bookId?: string; switcher: ReactNode; onCards: () => void }) {
  const [slots, setSlots, slotsRef] = useRefState<(QuizItem | null)[] | null>(null)
  const [sorts, setSorts, sortsRef] = useRefState<Sorted[]>([])
  /** sorts before this index were synced and can't be taken back */
  const [locked, setLocked, lockedRef] = useRefState(0)
  const [pause, setPause, pauseRef] = useRefState(false)
  const [mode, setMode, modeRef] = useRefState<QuizMode>('due')
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(new Set())
  const [round, setRound] = useState(0)
  const [tally, setTally] = useState({ known: 0, unknown: 0 })
  const [over, setOver] = useState<Zone | null>(null)
  const [info, setInfo] = useState<QuizItem | null>(null)
  const [end, setEnd] = useState<EndInfo | null>(null)
  const roundItems = useRef<QuizItem[]>([])
  const queue = useRef<Promise<void>>(Promise.resolve())
  const unsynced = useRef(0)
  const timer = useRef<number | undefined>(undefined)
  const focusAfter = useRef<number | null>(null)
  const zonesRef = useRef<HTMLDivElement>(null)

  const sync = useCallback(() => {
    if (!unsynced.current) return
    unsynced.current = 0
    // what the other devices have can't be taken back here any more
    setLocked(sortsRef.current.length)
    void syncDrive()
  }, [setLocked, sortsRef])

  const finish = useCallback(async () => {
    window.clearTimeout(timer.current)
    setPause(false)
    await queue.current
    const now = new Date()
    // the other types chosen for the card quiz
    const otherTypes = (await getSettings()).cardTypes.filter(t => !TILE_TYPES.includes(t))
    const [dueLeft, practice, nextDue, others] = await Promise.all([
      countDue(now, bookId, TILE_TYPES),
      countPractice(bookId, now, TILE_TYPES),
      nextDueAt(bookId, TILE_TYPES),
      otherTypes.length ? countDue(now, bookId, otherTypes) : 0,
    ])
    setInfo(null)
    setSlots([])
    setEnd({ dueLeft, practice, nextDue, others })
    sync()
  }, [bookId, setPause, setSlots, sync])

  /** The cards of the next round: `carried` (not known last time) and fresh ones. */
  const fetchRound = useCallback(
    async (m: QuizMode, carried: QuizItem[] = [], exclude?: Set<string>) => {
      const size = roundSize(window.innerWidth)
      const { newCardsPerDay } = await getSettings()
      const batch = await loadQuizSession({ limit: size, newPerDay: newCardsPerDay, bookId, extra: m === 'practice', exclude, types: TILE_TYPES })
      const keep = new Set(carried.map(i => i.card.id))
      const fresh = batch.filter(i => !keep.has(i.card.id)).slice(0, Math.max(0, size - carried.length))
      return nextRound(carried, fresh, size)
    },
    [bookId],
  )

  const start = useCallback(
    (items: QuizItem[], m: QuizMode) => {
      setMode(m)
      if (!items.length) return void finish()
      roundItems.current = items
      setSorts([])
      setLocked(0)
      setFlipped(new Set())
      setPause(false)
      setEnd(null)
      setSlots(items)
      setRound(r => r + 1)
    },
    [finish, setLocked, setMode, setPause, setSlots, setSorts],
  )

  const load = useCallback(async (m: QuizMode) => start(await fetchRound(m), m), [fetchRound, start])

  useEffect(() => {
    let live = true
    setRound(0)
    setTally({ known: 0, unknown: 0 })
    void fetchRound('due').then(items => live && start(items, 'due'))
    return () => {
      live = false
    }
  }, [fetchRound, start])

  // leaving the quiz in the middle of a round still syncs its answers (once they are written)
  useEffect(() => () => void queue.current.then(sync), [sync])
  useEffect(() => () => window.clearTimeout(timer.current), [])

  /** After the short pause: the next round, with the words not known in this one. */
  const advance = useCallback(async () => {
    await queue.current
    if (unsynced.current >= SYNC_EVERY) sync()
    const carried: QuizItem[] = []
    for (const s of sortsRef.current) {
      if (s.zone !== 'unknown') continue
      // the card as the answer left it: the next answer starts from there
      const card = await db.cards.get(s.item.card.id)
      if (card && !card.suspended) carried.push({ ...s.item, card })
    }
    const m = modeRef.current
    start(await fetchRound(m, carried, new Set(roundItems.current.map(i => i.card.id))), m)
  }, [fetchRound, modeRef, sortsRef, start, sync])

  const sort = useCallback(
    (index: number, zone: Zone, fromKeys = false) => {
      const items = slotsRef.current
      const item = items?.[index]
      if (!items || !item || pauseRef.current) return
      const rest = items.map((x, i) => (i === index ? null : x))
      const entry: Sorted = { index, item, zone }
      setSlots(rest)
      setSorts([...sortsRef.current, entry])
      setTally(t => ({ ...t, [zone]: t[zone] + 1 }))
      setOver(null)
      vibrate()
      if (fromKeys) focusAfter.current = index
      // answers are written one after the other (an undo waits for them); a failed one stops none after it
      queue.current = queue.current
        .then(async () => {
          entry.undo = (await recordReview(item.card, GRADE[zone], { via: 'tiles' })).undo
          unsynced.current++
        })
        .catch(e => console.error('tile answer not saved', e))
      if (rest.every(x => !x)) {
        setPause(true)
        timer.current = window.setTimeout(() => {
          // from here on the round is over: no more taking back
          setLocked(sortsRef.current.length)
          void advance()
        }, ROUND_PAUSE_MS)
      }
    },
    [advance, pauseRef, setLocked, setPause, setSlots, setSorts, slotsRef, sortsRef],
  )

  /** Takes back the round's last answer; the tile goes back to its place. */
  const undo = useCallback(async () => {
    const list = sortsRef.current
    const entry = list[list.length - 1]
    if (!entry || list.length <= lockedRef.current) return
    window.clearTimeout(timer.current)
    setPause(false)
    setSorts(list.slice(0, -1))
    await queue.current
    if (entry.undo) {
      await undoReview(entry.undo)
      unsynced.current = Math.max(0, unsynced.current - 1)
    }
    const card = entry.undo?.card ?? entry.item.card
    setSlots(slotsRef.current!.map((x, i) => (i === entry.index ? { ...entry.item, card } : x)))
    setTally(t => ({ ...t, [entry.zone]: t[entry.zone] - 1 }))
  }, [lockedRef, setPause, setSlots, setSorts, slotsRef, sortsRef])

  const flip = useCallback((cardId: string) => {
    setFlipped(f => {
      const next = new Set(f)
      if (!next.delete(cardId)) next.add(cardId)
      return next
    })
  }, [])

  // keyboard: Space/Enter flips, ← or 1 "Kenn ich nicht", → or 3 "Kenn ich", Ctrl+Z takes back
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target?.closest?.('input, textarea, select')) return
      if (info) {
        if (e.key === 'Escape') setInfo(null)
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        void undo()
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const items = slotsRef.current
      if (!items) return
      const tile = target?.closest?.<HTMLElement>('.tile')
      const index = tile ? Number(tile.dataset.index) : items.findIndex(Boolean)
      const item = items[index]
      if (!item) return
      if (e.key === ' ' || e.key === 'Enter') {
        // a focused button (✗, ✓, Beenden …) answers by itself
        if (target && target !== tile && target.closest('button, a')) return
        e.preventDefault()
        flip(item.card.id)
      } else if (e.key === 'ArrowLeft' || e.key === '1') {
        e.preventDefault()
        sort(index, 'unknown', true)
      } else if (e.key === 'ArrowRight' || e.key === '3') {
        e.preventDefault()
        sort(index, 'known', true)
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [flip, info, slotsRef, sort, undo])

  // after a keyboard answer the focus moves on to the next tile
  useEffect(() => {
    const from = focusAfter.current
    if (from === null || !slots) return
    focusAfter.current = null
    const order = [...slots.keys()].map(i => (from + 1 + i) % slots.length)
    const next = order.find(i => slots[i])
    if (next !== undefined) document.querySelector<HTMLElement>(`.tile[data-index="${next}"]`)?.focus()
  }, [slots])

  const bar = useCallback(() => zonesRef.current?.getBoundingClientRect() ?? null, [])

  if (!slots) return <p className="muted">Lade …</p>

  if (!slots.length) {
    const done = tally.known + tally.unknown
    return (
      <QuizEnd
        bookId={bookId}
        types={TILE_TYPES}
        tiles
        done={done}
        summary={`${done} ${done === 1 ? 'Wort' : 'Wörter'} · ${tally.known} gekannt · ${tally.unknown} nicht gekannt`}
        info={end ?? { dueLeft: 0, practice: 0, nextDue: null }}
        switcher={switcher}
        onContinue={m => void load(m)}
        onCards={onCards}
      />
    )
  }

  const known = count(sorts, 'known')
  const unknown = count(sorts, 'unknown')
  const canUndo = sorts.length > locked
  return (
    <section className="quiz tile-quiz" data-testid="tile-quiz">
      <header className="page-head">
        <h1>Quiz</h1>
        {switcher}
        <button className="quiz-stop" onClick={() => void finish()} data-testid="quiz-stop">
          Beenden
        </button>
        <div className="quiz-head-row">
          <BookPicker bookId={bookId} types={TILE_TYPES} />
          <span className="muted" data-testid="quiz-progress">
            {mode === 'practice' ? 'Freies Üben · ' : ''}Runde {round} · {tally.known + tally.unknown} erledigt
          </span>
        </div>
      </header>
      <div className="tiles">
        {slots.map((item, i) =>
          item ? (
            <Tile
              key={item.card.id}
              item={item}
              index={i}
              flipped={flipped.has(item.card.id)}
              onFlip={() => flip(item.card.id)}
              onSort={z => sort(i, z)}
              onInfo={() => setInfo(item)}
              onOver={setOver}
              bar={bar}
            />
          ) : (
            <div key={`slot-${i}`} className="tile-slot" aria-hidden />
          ),
        )}
        {pause && (
          <p className="tile-round-done" data-testid="round-done">
            Runde {round}: {known} ✓ · {unknown} ✗
          </p>
        )}
      </div>
      <div className="tile-zones" ref={zonesRef}>
        <div className={`tile-zone unknown${over === 'unknown' ? ' over' : ''}`} data-testid="zone-unknown">
          <span>✗ Kenn ich nicht</span>
          <span key={unknown} className="tile-count" data-testid="count-unknown">
            {unknown}
          </span>
        </div>
        <button className="tile-undo" disabled={!canUndo} onClick={() => void undo()} title="Rückgängig (Strg+Z)" aria-label="Rückgängig" data-testid="tile-undo">
          ↶
        </button>
        <div className={`tile-zone known${over === 'known' ? ' over' : ''}`} data-testid="zone-known">
          <span>Kenn ich ✓</span>
          <span key={known} className="tile-count" data-testid="count-known">
            {known}
          </span>
        </div>
      </div>
      {info && <InfoSheet item={info} onClose={() => setInfo(null)} />}
    </section>
  )
}
