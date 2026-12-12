// Behaviour of the website (index.qmd): the "Probier's aus" demo, the install tabs and the questions.
// Plain JavaScript, no build step: Quarto copies this folder as it is. Without JavaScript the page still
// shows everything (words underlined, all tabs and answers open).
import { createTwoFingerTap, nextMode, parseSenses, sentenceAround, splitAt } from './demo-lib.js'

/**
 * Small DOM helper: text only, never HTML strings.
 * @param {string} tag
 * @param {Record<string, string>} [props]
 * @param {...(Node | string | false | undefined)} children
 */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) el.setAttribute(k, v)
  for (const c of children) if (c) el.append(c)
  return el
}

const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

// --- demo: reader modes; tap a word → lookup card → "Speichern" flips it into a quiz card -----------------
// The modes come from index.qmd (::: modes with [Label]{.mode mode="…" icon="…" hint="…"}), like in the app:
// read (taps do nothing), translate (lookup), mark (a tap marks the word). A two-finger tap on the book, the
// buttons and the keys l / u / m switch them.

/** @type {Record<string, string>} */
const MARK_COLORS = { yellow: 'Gelb', green: 'Grün', blue: 'Blau', pink: 'Rosa' }
/** @type {Record<string, string>} */
const MODE_KEYS = { l: 'read', u: 'translate', ü: 'translate', m: 'mark' }

function setupDemo() {
  const demo = /** @type {HTMLElement | null} */ (document.querySelector('.demo'))
  if (!demo) return
  const book = /** @type {HTMLElement | null} */ (demo.querySelector('.book'))
  const bar = /** @type {HTMLElement | null} */ (document.querySelector('.modes'))

  const modes = [...(bar?.querySelectorAll('span.mode') ?? [])].map(span => {
    const el = /** @type {HTMLElement} */ (span)
    return { mode: el.dataset.mode ?? '', icon: el.dataset.icon ?? '', hint: el.dataset.hint ?? '', label: el.textContent ?? '' }
  })
  let mode = 'translate'
  const hintOf = (/** @type {string} */ m) => modes.find(x => x.mode === m)?.hint || 'Tippe im Text auf ein unterstrichenes Wort.'

  const emptyText = h('p', {}, hintOf(mode))
  const empty = h('div', { class: 'card-empty' }, h('span', { class: 'hint-dot', 'aria-hidden': 'true' }), emptyText)
  const card = h('div', { class: 'demo-card', 'aria-live': 'polite' }, empty)
  demo.append(card)
  demo.dataset.mode = mode

  // [word]{.w …} arrives as <span>: turn each into a button, remembering its sentence
  /** @type {HTMLButtonElement[]} */
  const buttons = []
  for (const span of /** @type {NodeListOf<HTMLElement>} */ (demo.querySelectorAll('span.w'))) {
    const para = span.closest('p')
    let sentence = span.textContent ?? ''
    if (para) {
      const before = document.createRange()
      before.setStart(para, 0)
      before.setEndBefore(span)
      const start = before.toString().length
      sentence = sentenceAround(para.textContent ?? '', start, start + (span.textContent ?? '').length)
    }
    const button = /** @type {HTMLButtonElement} */ (h('button', { type: 'button', class: 'w', 'aria-pressed': 'false' }, span.textContent ?? ''))
    Object.assign(button.dataset, span.dataset, { sentence })
    span.replaceWith(button)
    buttons.push(button)
  }

  /** @type {HTMLButtonElement | undefined} */
  let active

  /** @param {boolean} [focusBack] */
  const close = (focusBack = true) => {
    active?.setAttribute('aria-pressed', 'false')
    const from = active
    active = undefined
    emptyText.textContent = hintOf(mode)
    card.replaceChildren(empty)
    if (focusBack) from?.focus()
  }

  /** @param {HTMLButtonElement} button */
  const select = button => {
    for (const b of buttons) b.setAttribute('aria-pressed', String(b === button))
    active = button
  }

  // on a phone the card sits below the text: bring it into view
  const reveal = () => {
    const rect = card.getBoundingClientRect()
    if (rect.top > innerHeight - 120 || rect.bottom < 0) card.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' })
  }

  const closeButton = () => h('button', { type: 'button', class: 'x', 'aria-label': 'Schließen' }, '×')

  /**
   * translate mode: lookup card, "Speichern" flips it into a quiz card
   * @param {HTMLButtonElement} button
   */
  const open = button => {
    const word = button.textContent ?? ''
    const { pos = '', de = '', senses, sentence = '' } = button.dataset
    select(button)
    const [before, match, after] = splitAt(sentence, word)

    const save = h('button', { type: 'button', class: 'btn btn-navy' }, 'Speichern')
    const ignore = h('button', { type: 'button', class: 'btn btn-plain' }, 'Ignorieren')
    const x = closeButton()
    const front = h(
      'div',
      { class: 'face front' },
      h('div', { class: 'face-head' }, h('h3', { lang: 'en' }, word), pos && h('span', { class: 'pos' }, '· ' + pos), x),
      h('p', { class: 'label' }, 'Übersetzung im Satz'),
      h('div', { class: 'translation' }, de),
      h('p', { class: 'sentence', lang: 'en' }, before, h('mark', {}, match), after),
      h('p', { class: 'label' }, `Wörterbuch („${word}“)`),
      h('ul', { class: 'dict' }, ...parseSenses(senses).map(s => h('li', {}, s))),
      h('div', { class: 'face-actions' }, save, ignore),
    )

    const uncover = h('button', { type: 'button', class: 'btn btn-navy' }, 'Aufdecken')
    const actions = h('div', { class: 'face-actions' }, uncover)
    const back = h(
      'div',
      { class: 'face back', inert: '' },
      h('p', { class: 'quiz-kicker' }, 'Quiz · Lückentext'),
      h('p', { class: 'quiz-text', lang: 'en' }, before, h('span', { class: 'gap', 'aria-label': 'Lücke' }), after),
      h('p', { class: 'label' }, 'Hinweis: ' + de),
      actions,
    )
    const flip = h('div', { class: 'flip' }, front, back)
    card.replaceChildren(flip)

    x.addEventListener('click', () => close())
    ignore.addEventListener('click', () => close())
    save.addEventListener('click', () => {
      button.classList.add('saved')
      front.setAttribute('inert', '')
      back.removeAttribute('inert')
      flip.classList.add('flipped')
      setTimeout(() => uncover.focus({ preventScroll: true }), reduceMotion() ? 0 : 450)
    })
    uncover.addEventListener('click', () => {
      const more = h('button', { type: 'button', class: 'btn btn-plain' }, 'Weiterlesen')
      more.addEventListener('click', () => close())
      uncover.replaceWith(more)
      actions.before(
        h('div', { class: 'solution' }, h('b', { lang: 'en' }, word), h('span', {}, de)),
        h('p', { class: 'quiz-note' }, 'Im Quiz kommt dieses Wort wieder, kurz bevor du es vergessen würdest.'),
      )
      more.focus({ preventScroll: true })
    })
    reveal()
  }

  /**
   * mark mode: a tap marks the word (yellow first), the card changes its color or removes the mark
   * @param {HTMLButtonElement} button
   */
  const openMark = button => {
    const word = button.textContent ?? ''
    const { sentence = '' } = button.dataset
    button.dataset.color ||= 'yellow'
    select(button)
    const [before, match, after] = splitAt(sentence, word)

    const marked = h('mark', { 'data-color': button.dataset.color }, match)
    const swatches = Object.entries(MARK_COLORS).map(([color, name]) => {
      const swatch = h('button', { type: 'button', class: 'swatch', 'data-color': color, 'aria-label': name, 'aria-pressed': String(color === button.dataset.color) })
      swatch.addEventListener('click', () => {
        button.dataset.color = color
        marked.dataset.color = color
        for (const s of swatches) s.setAttribute('aria-pressed', String(s === swatch))
      })
      return swatch
    })
    const done = h('button', { type: 'button', class: 'btn btn-navy' }, 'Fertig')
    const remove = h('button', { type: 'button', class: 'btn btn-plain' }, 'Entfernen')
    const x = closeButton()
    card.replaceChildren(
      h(
        'div',
        { class: 'face mark-card' },
        h('div', { class: 'face-head' }, h('h3', { lang: 'en' }, word), h('span', { class: 'pos' }, '· markiert'), x),
        h('p', { class: 'sentence', lang: 'en' }, before, marked, after),
        h('p', { class: 'label' }, 'Farbe'),
        h('div', { class: 'swatches', role: 'group', 'aria-label': 'Farbe' }, ...swatches),
        h('p', { class: 'quiz-note' }, 'In der App schreibst du eine Notiz dazu und findest alle Markierungen eines Buchs in einer Liste wieder.'),
        h('div', { class: 'face-actions' }, done, remove),
      ),
    )
    x.addEventListener('click', () => close())
    done.addEventListener('click', () => close())
    remove.addEventListener('click', () => {
      delete button.dataset.color
      close()
    })
    reveal()
  }

  // switching modes: buttons from ::: modes, a short note in the book like the app's toast
  const toast = h('div', { class: 'demo-toast', role: 'status' })
  book?.append(toast)
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let toastTimer
  /** @type {HTMLButtonElement[]} */
  const modeButtons = []

  /** @param {string} next */
  const setMode = next => {
    const info = modes.find(m => m.mode === next)
    if (!info) return
    mode = next
    demo.dataset.mode = mode
    for (const b of modeButtons) b.setAttribute('aria-pressed', String(b.dataset.mode === mode))
    for (const b of buttons) {
      if (mode === 'read') {
        b.tabIndex = -1
        b.setAttribute('aria-disabled', 'true')
      } else {
        b.removeAttribute('tabindex')
        b.removeAttribute('aria-disabled')
      }
    }
    close(false)
    toast.textContent = `Modus: ${info.label} – ${info.hint}`
    toast.classList.add('show')
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2200)
  }

  if (bar && modes.length) {
    const group = h('div', { class: 'mode-group', role: 'group', 'aria-label': 'Modus' })
    for (const m of modes) {
      const key = Object.keys(MODE_KEYS).find(k => MODE_KEYS[k] === m.mode)
      const b = /** @type {HTMLButtonElement} */ (
        h(
          'button',
          { type: 'button', class: 'mode', 'data-mode': m.mode, 'aria-pressed': String(m.mode === mode), title: key ? `${m.label} (Taste ${key})` : m.label },
          h('span', { class: 'mode-icon', 'data-icon': m.icon, 'aria-hidden': 'true' }),
          h('span', { class: 'mode-label' }, m.label),
        )
      )
      b.addEventListener('click', () => setMode(m.mode))
      modeButtons.push(b)
      group.append(b)
    }
    bar.replaceChildren(group)
    bar.classList.add('ready')

    // keys only while the focus is in the demo, never on the whole page
    for (const area of [bar, demo])
      area.addEventListener('keydown', e => {
        if (e.ctrlKey || e.metaKey || e.altKey) return
        const next = MODE_KEYS[e.key.toLowerCase()]
        if (next) setMode(next)
      })

    // two-finger tap on the book, as in the app
    if (book) {
      const gesture = createTwoFingerTap()
      /** @param {TouchEvent} e */
      const sample = e => ({
        touches: e.touches.length,
        points: [...e.changedTouches].map(t => ({ id: t.identifier, x: t.clientX, y: t.clientY })),
        t: e.timeStamp,
      })
      const passive = { passive: true }
      book.addEventListener('touchstart', e => gesture.start(sample(e)), passive)
      book.addEventListener('touchmove', e => gesture.move(sample(e)), passive)
      book.addEventListener('touchend', e => {
        if (gesture.end(sample(e))) setMode(nextMode(modes.map(m => m.mode), mode))
      }, passive)
      book.addEventListener('touchcancel', e => gesture.cancel(e.timeStamp), passive)
      // the fingers of such a gesture do not tap a word
      book.addEventListener('click', e => {
        if (gesture.multi(e.timeStamp)) e.stopPropagation()
      }, true)
    }
  }

  for (const b of buttons)
    b.addEventListener('click', () => {
      if (mode === 'read') return
      if (b === active) close()
      else if (mode === 'mark') openMark(b)
      else open(b)
    })
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && active) close()
  })
}

// --- install tabs (WAI-ARIA tabs pattern) from ::: {.tab label="…" device="…"} ----------------------------
function setupTabs() {
  const box = document.querySelector('.tabs')
  if (!box) return
  const panels = /** @type {HTMLElement[]} */ ([...box.querySelectorAll(':scope > .tab')])
  const list = h('div', { class: 'tablist', role: 'tablist', 'aria-label': 'Gerät' })
  const tabs = panels.map((panel, i) => {
    panel.id ||= `panel-${i}`
    panel.setAttribute('role', 'tabpanel')
    panel.tabIndex = 0
    const tab = /** @type {HTMLButtonElement} */ (h('button', { type: 'button', role: 'tab', id: `tab-${i}`, 'aria-controls': panel.id }, panel.getAttribute('label') ?? ''))
    panel.setAttribute('aria-labelledby', tab.id)
    list.append(tab)
    return tab
  })
  box.prepend(list)
  box.classList.add('ready')

  /** @param {number} index @param {boolean} [focus] */
  const select = (index, focus = false) => {
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index))
      tab.tabIndex = i === index ? 0 : -1
      panels[i].hidden = i !== index
    })
    if (focus) tabs[index].focus()
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => select(i))
    tab.addEventListener('keydown', e => {
      /** @type {Record<string, number>} */
      const keys = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }
      if (!(e.key in keys)) return
      e.preventDefault()
      select((keys[e.key] + tabs.length) % tabs.length, true)
    })
  })
  // start with the visitor's device
  const ua = navigator.userAgent
  const device = /iPhone|iPad|iPod/.test(ua) ? 'ios' : /Android/.test(ua) ? 'android' : 'desktop'
  select(Math.max(0, panels.findIndex(p => p.dataset.device === device)))
}

// --- questions: ### question + answer → <details> --------------------------------------------------------
function setupFaq() {
  const faq = document.querySelector('.faq')
  if (!faq) return
  for (const q of [...faq.querySelectorAll(':scope > h3')]) {
    const details = h('details', { id: q.id }, h('summary', {}, q.textContent ?? ''))
    let next = q.nextElementSibling
    while (next && next.tagName !== 'H3') {
      const move = next
      next = next.nextElementSibling
      details.append(move)
    }
    q.replaceWith(details)
  }
}

setupDemo()
setupTabs()
setupFaq()
