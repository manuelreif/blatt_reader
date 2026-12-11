// Behaviour of the website (index.qmd): the "Probier's aus" demo, the install tabs and the questions.
// Plain JavaScript, no build step: Quarto copies this folder as it is. Without JavaScript the page still
// shows everything (words underlined, all tabs and answers open).
import { parseSenses, sentenceAround, splitAt } from './demo-lib.js'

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

// --- demo: tap a word → lookup card → "Speichern" flips it into a quiz card ------------------------------
function setupDemo() {
  const demo = document.querySelector('.demo')
  if (!demo) return
  const empty = h('div', { class: 'card-empty' }, h('span', { class: 'hint-dot', 'aria-hidden': 'true' }), h('p', {}, 'Tippe im Text auf ein unterstrichenes Wort.'))
  const card = h('div', { class: 'demo-card', 'aria-live': 'polite' }, empty)
  demo.append(card)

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

  const close = () => {
    active?.setAttribute('aria-pressed', 'false')
    const from = active
    active = undefined
    card.replaceChildren(empty)
    from?.focus()
  }

  /** @param {HTMLButtonElement} button */
  const open = button => {
    const word = button.textContent ?? ''
    const { pos = '', de = '', senses, sentence = '' } = button.dataset
    for (const b of buttons) b.setAttribute('aria-pressed', String(b === button))
    active = button
    const [before, match, after] = splitAt(sentence, word)

    const save = h('button', { type: 'button', class: 'btn btn-navy' }, 'Speichern')
    const ignore = h('button', { type: 'button', class: 'btn btn-plain' }, 'Ignorieren')
    const x = h('button', { type: 'button', class: 'x', 'aria-label': 'Schließen' }, '×')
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

    const reveal = h('button', { type: 'button', class: 'btn btn-navy' }, 'Aufdecken')
    const actions = h('div', { class: 'face-actions' }, reveal)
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

    x.addEventListener('click', close)
    ignore.addEventListener('click', close)
    save.addEventListener('click', () => {
      button.classList.add('saved')
      front.setAttribute('inert', '')
      back.removeAttribute('inert')
      flip.classList.add('flipped')
      setTimeout(() => reveal.focus({ preventScroll: true }), reduceMotion() ? 0 : 450)
    })
    reveal.addEventListener('click', () => {
      const more = h('button', { type: 'button', class: 'btn btn-plain' }, 'Weiterlesen')
      more.addEventListener('click', close)
      reveal.replaceWith(more)
      actions.before(
        h('div', { class: 'solution' }, h('b', { lang: 'en' }, word), h('span', {}, de)),
        h('p', { class: 'quiz-note' }, 'Im Quiz kommt dieses Wort wieder, kurz bevor du es vergessen würdest.'),
      )
      more.focus({ preventScroll: true })
    })

    // on a phone the card sits below the text: bring it into view
    const rect = card.getBoundingClientRect()
    if (rect.top > innerHeight - 120 || rect.bottom < 0) card.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' })
  }

  for (const b of buttons) b.addEventListener('click', () => (b === active ? close() : open(b)))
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
