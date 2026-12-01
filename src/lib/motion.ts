/**
 * Chaptered scrolling (veramen-style, but hybrid).
 *
 * Desktop (fine pointer, motion allowed): a small chapter controller owns the wheel and the keys.
 * - One gesture = one chapter. Every wheel event is cancelled; a move starts once a *new* gesture has
 *   travelled a few pixels. While a move plays, and for the rest of the gesture that started it (trackpad
 *   inertia keeps firing for ~1 s), nothing else moves the page — you can never end up between chapters.
 * - A chapter taller than the screen is read first (smooth in-chapter scrolling), then the next gesture leaves it.
 * - Far jumps (links, console, Home/End) are ONE eased trip — slow start, steady cruise through the chapters
 *   in between, slow arrival — never a chain of per-chapter animations.
 * - Anything that moves the page natively (touch on a hybrid laptop, find-in-page, Tab focus) settles back
 *   onto a chapter.
 * Touch devices and reduced motion: plain native scrolling with CSS scroll-snap (see index.css).
 * The page stays a normal document underneath: crawlable, keyboard- and screen-reader-friendly.
 */
import { hasFinePointer, prefersReducedMotion } from './env'

/** How many overlays currently hold the scroll (dialogs can stack: a panel + the ⌘K console). */
let locks = 0
const lockWatchers = new Set<(locked: boolean) => void>()
/** Be told when an overlay takes / gives back the page (the 3D world pauses behind dialogs). */
export function onScrollLock(fn: (locked: boolean) => void) { lockWatchers.add(fn); return () => { lockWatchers.delete(fn) } }

let active = false
let tween: { from: number; to: number; t0: number; dur: number } | null = null
let free: number | null = null // in-chapter target (chapters taller than the viewport)
let raf = 0, lastFrame = 0, arrivedAt = 0

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const chapterEls = () => [...document.querySelectorAll<HTMLElement>('.chapter')]
/**
 * Resting range of each chapter: [top, end] — end > top only when the chapter is really taller than the screen.
 * A small overflow (mostly bottom padding) counts as fitting: reading it would cost a notch for a few pixels.
 */
export function chapterStops() {
  const slack = Math.min(140, innerHeight * 0.2)
  const els = chapterEls()
  // the last chapter keeps any overflow: nothing comes after it, so its bottom must stay reachable
  return els.map((el, i) => { const top = el.offsetTop, over = el.offsetHeight - innerHeight; return { top, end: top + (over > (i === els.length - 1 ? 1 : slack) ? over : 0) } })
}
const indexAt = (y: number, s = chapterStops()) => Math.max(0, s.filter(st => st.top <= y + 2).length - 1)
// in-out, cubic: gentle at both ends, a long steady middle on far trips
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
const setY = (y: number) => window.scrollTo({ top: Math.round(y * 10) / 10, behavior: 'instant' as ScrollBehavior })

function tick(now: number) {
  raf = 0
  const dt = Math.min(0.05, (now - (lastFrame || now)) / 1000); lastFrame = now
  if (tween) {
    const p = Math.min(1, (now - tween.t0) / tween.dur)
    setY(tween.from + (tween.to - tween.from) * ease(p))
    if (p >= 1) { tween = null; arrivedAt = now }
  } else if (free !== null) {
    const y = scrollY, k = 1 - Math.exp(-dt * 9) // frame-rate independent glide
    if (Math.abs(free - y) < 0.6) { setY(free); free = null } else setY(y + (free - y) * k)
  }
  if (tween || free !== null) raf = requestAnimationFrame(tick)
  else lastFrame = 0
}
const run = () => { if (!raf) raf = requestAnimationFrame(tick) }

/** One eased trip to y; its length grows gently with the number of chapters crossed. */
function travel(to: number, crossed: number) {
  const from = scrollY
  free = null
  if (Math.abs(to - from) < 1) return
  tween = { from, to, t0: performance.now(), dur: Math.min(2700, 1150 + 430 * (Math.max(1, crossed) - 1)) }
  run()
}
function goToChapter(i: number, at: 'top' | 'end' = 'top') {
  const s = chapterStops()
  i = clamp(i, 0, s.length - 1)
  travel(at === 'end' ? s[i].end : s[i].top, Math.abs(i - indexAt(scrollY, s)))
}
const focusChapter = (i: number) => {
  // the next Tab continues from the chapter you arrived in, not the one you left
  const el = chapterEls()[i]
  if (el && !el.contains(document.activeElement)) { el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }) }
}

/** A step of `d` px from the current resting point: inside a tall chapter, else to the next / previous chapter. */
function step(d: number): 'inside' | 'moved' | 'none' {
  const s = chapterStops()
  const y0 = free ?? scrollY
  const i = indexAt(y0, s), st = s[i]
  if (d > 0 && y0 < st.end - 1) { free = Math.min(st.end, y0 + d); run(); return 'inside' }
  if (d < 0 && y0 > st.top + 1 && y0 <= st.end + 1) { free = Math.max(st.top, y0 + d); run(); return 'inside' }
  if (d < 0 && y0 > st.end + 1) { travel(st.end, 1); return 'moved' } // between two chapters: back onto this one
  const to = d > 0 ? i + 1 : i - 1
  if (to < 0 || to >= s.length) return 'none'
  travel(d > 0 ? s[to].top : s[to].end, 1)
  focusChapter(to)
  return 'moved'
}

// ---- wheel: gesture detection --------------------------------------------------------------------
let lastWheel = 0, lastWheelAt = 0, lastAbs = 0, lastSign = 0, used = false, travelled = 0
function onWheel(e: WheelEvent) {
  if (e.ctrlKey) return // pinch-zoom
  const target = e.target as Element | null
  if (target?.closest?.('[data-own-scroll]')) return // panels, the console, the case study scroll themselves
  e.preventDefault()
  if (locks > 0 || document.querySelector('dialog[open]')) return
  const d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1)
  if (!d) return
  // e.timeStamp: when the input happened, even if the main thread was busy when we got it
  const now = e.timeStamp || performance.now(), abs = Math.abs(d), sign = Math.sign(d)
  // a new gesture: after a pause, on a change of direction, or a fresh swipe rising out of the last one's inertia
  const fresh = now - lastWheel > 240 || sign !== lastSign || abs > lastAbs * 1.6 + 6
  lastWheel = now; lastWheelAt = performance.now(); lastAbs = abs; lastSign = sign
  // mid-move (and a breath after it): nothing moves, and whatever gesture is under way is spent
  if (tween || performance.now() - arrivedAt < 180) { used = true; return }
  if (fresh) { used = false; travelled = 0 }
  if (used) return
  travelled += d
  const s = chapterStops(), y0 = free ?? scrollY, st = s[indexAt(y0, s)]
  const inside = (d > 0 && y0 < st.end - 1) || (d < 0 && y0 > st.top + 1 && y0 <= st.end + 1)
  if (inside) {
    const r = step(d)
    // reaching the edge of a tall chapter spends the gesture: leaving it takes a new one
    if (r === 'inside' && (free === st.end || free === st.top)) used = true
    travelled = 0
    return
  }
  if (Math.abs(travelled) < 22) return // a deliberate nudge, not a twitch
  used = true; travelled = 0
  step(sign * 120)
}

// ---- keyboard --------------------------------------------------------------------------------------
function onKey(e: KeyboardEvent) {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || locks > 0) return
  const t = (e.target instanceof Element ? e.target : document.body) as HTMLElement
  if (t.closest('input, textarea, select, [contenteditable], [role=slider], [role=tab], dialog[open], .surf-stage') || document.querySelector('dialog[open]')) return
  if (e.key === ' ' && t.closest('button, a, summary, [role=button]')) return // Space activates the control
  const n = chapterEls().length
  const small = innerHeight * 0.18, big = innerHeight * 0.85
  let d = 0
  if (e.key === 'ArrowDown') d = small
  else if (e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)) d = big
  else if (e.key === 'ArrowUp') d = -small
  else if (e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)) d = -big
  else if (e.key === 'Home' || e.key === 'End') {
    e.preventDefault()
    if (tween) return
    const to = e.key === 'Home' ? 0 : n - 1
    goToChapter(to); focusChapter(to)
    return
  }
  if (!d) return
  e.preventDefault()
  if (tween) return // one move at a time
  step(d)
}

// ---- anything native (touch on a hybrid laptop, find-in-page, Tab focus) settles onto a chapter ----
let settleTimer = 0
function settle() {
  if (tween || free !== null || locks > 0 || performance.now() - lastWheelAt < 250) return
  const s = chapterStops(), y = scrollY
  if (s.some(st => y >= st.top - 1 && y <= st.end + 1)) return
  // prefer the chapter holding the keyboard focus, else the nearest resting point
  const focused = (document.activeElement as HTMLElement | null)?.closest('.chapter')
  const fi = focused ? chapterEls().indexOf(focused as HTMLElement) : -1
  const pick = (st: { top: number; end: number }) => clamp(y, st.top, st.end)
  let best = fi >= 0 ? pick(s[fi]) : pick(s[0])
  if (fi < 0) for (const st of s) if (Math.abs(pick(st) - y) < Math.abs(best - y)) best = pick(st)
  travel(best, 1)
}
const onNativeScroll = () => { if (!tween && free === null) { clearTimeout(settleTimer); settleTimer = window.setTimeout(settle, 140) } }
let resizeTimer = 0
const onResize = () => {
  clearTimeout(resizeTimer)
  resizeTimer = window.setTimeout(() => { if (tween || free !== null) return; const s = chapterStops(), st = s[indexAt(scrollY, s)]; setY(clamp(scrollY, st.top, st.end)) }, 150)
}

export function startScroll() {
  if (active || prefersReducedMotion() || !hasFinePointer()) return
  active = true
  document.documentElement.classList.add('chap-on')
  addEventListener('wheel', onWheel, { passive: false })
  addEventListener('keydown', onKey)
  addEventListener('scroll', onNativeScroll, { passive: true })
  addEventListener('resize', onResize)
}

export function scrollToId(id: string) {
  const el = document.getElementById(id)
  if (!el) return
  if (active) {
    const chapters = chapterEls()
    const i = chapters.findIndex(c => c === el || c.contains(el))
    if (i >= 0 && chapters[i] === el) goToChapter(i)
    else {
      const s = chapterStops(), y = el.getBoundingClientRect().top + scrollY
      travel(clamp(y, 0, document.documentElement.scrollHeight - innerHeight), Math.abs(indexAt(y, s) - indexAt(scrollY, s)))
    }
  } else el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  // Move keyboard focus to the chapter too, so keyboard / screen-reader users land there.
  el.setAttribute('tabindex', '-1')
  el.focus({ preventScroll: true })
}

/** Hold (true) / release (false) the page scroll while an overlay is open. Calls must be paired. */
export const stopScroll = (on: boolean) => {
  locks = Math.max(0, locks + (on ? 1 : -1))
  if (locks > 0) { tween = null; free = null } else window.setTimeout(settle, 60) // a dialog may have cut a move short
  lockWatchers.forEach(fn => fn(locks > 0))
}
