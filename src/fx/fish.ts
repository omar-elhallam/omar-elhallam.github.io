/**
 * The skills chapter is the sea floor — so a fish lives there, behind the paper veil of the toolbox.
 *
 * It roams freely. Bring the cursor close and it gets curious: it follows, closes in until its mouth touches
 * the board cursor… and starts eating it, bite by bite (the bites are carved into the cursor, see board.ts).
 * Pull away and it chases; get far enough and it loses interest. Once the cursor is fully eaten the fish swims
 * off, sated, and roams again — one click brings the cursor back.
 *
 * Steering: a heading and a speed, turning toward what it wants at a limited rate — that's what makes it swim
 * in curves instead of sliding. Paused while its chapter is off screen; never with reduced motion (the caller checks).
 *
 * Phones (touch = true): no cursor to eat. It roams in the scene above the text card; tap the water and it
 * darts to your finger, nibbles three times, and swims off. Smaller there, to fit the screen.
 */
import { BITE_COUNT, cursorBites } from './board'

const NS = 'http://www.w3.org/2000/svg'
const LEN = 208            // px, nose to tail — many times the cursor (phones: 140)
// ranges are measured from the MOUTH: a bigger fish must not reach further than the small one did
const NOTICE = 185         // the cursor gets noticed inside this radius…
const FORGET = 385         // …and forgotten beyond this one
const MARGIN = 110         // stays this far inside the chapter
const BITE_EVERY = 0.55    // s between bites
const NIBBLES = 3          // phones: bites per tap

type Mode = 'roam' | 'follow' | 'eat' | 'sated'

export function mountFish(section: HTMLElement, touch = false): () => void {
  const len = touch ? 140 : LEN, MOUTH = len * 0.44, k = len / LEN // k: speeds scale with the size
  const margin = touch ? 46 : MARGIN
  const svg = document.createElementNS(NS, 'svg')
  svg.setAttribute('class', 'fish')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('viewBox', '-60 -26 120 52')
  svg.setAttribute('width', String(len))
  svg.setAttribute('height', String(len * 52 / 120))
  // line-art fish, nose toward +x; tail and jaw are groups so they can move
  svg.innerHTML = `
    <g class="fish-body">
      <g class="fish-tail"><path d="M-30 0 L-52 -15 Q-46 0 -52 15 Z" /></g>
      <path d="M42 -1 C32 -17 4 -21 -16 -12 C-24 -8 -29 -4 -31 0 C-29 4 -24 8 -16 12 C4 21 32 17 40 3" />
      <g class="fish-jaw"><path d="M42 -1 L34 2 L40 3" /></g>
      <path class="fish-gold" d="M28 -10 C24 -3 24 3 28 10" />
      <path class="fish-gold" d="M-14 -11 C-6 -4 -6 4 -14 11" />
      <path d="M6 -16 Q-2 -26 -14 -24 L-8 -14" />
      <path d="M2 12 Q-4 20 -12 19" />
      <circle cx="32" cy="-5" r="2.2" class="fish-eye" />
    </g>`
  section.append(svg)
  const tail = svg.querySelector<SVGGElement>('.fish-tail')!
  const jaw = svg.querySelector<SVGGElement>('.fish-jaw')!

  let W = section.clientWidth, H = section.clientHeight
  let x = W * 0.72, y = touch ? H * 0.28 : H * 0.55, a = Math.PI * 0.9, speed = 50 * len / LEN
  let wander = a, mode: Mode = 'roam', phase = 0, sinceBite = 0, bites = 0, chomp = 0, calm = 0
  let px = -1e4, py = -1e4, hasPointer = false, lure = 0, nibbles = 0
  let raf = 0, last = 0, visible = false

  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    const r = section.getBoundingClientRect()
    px = e.clientX - r.left; py = e.clientY - r.top
    hasPointer = px > 0 && py > 0 && px < r.width && py < r.height
    kick()
  }
  const onLeave = () => { if (!touch) hasPointer = false }
  // phones: a tap on the scene (above the card) is food
  const onTap = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' || (e.target as Element).closest?.('.ch-body, header, dialog, a, button')) return
    const r = section.getBoundingClientRect()
    const tx = e.clientX - r.left, ty = e.clientY - r.top
    if (tx < 0 || ty < 0 || tx > r.width || ty > floorY()) return
    px = tx; py = ty; hasPointer = true; lure = 4; nibbles = 0; calm = 0
    if (mode !== 'eat') mode = 'follow'
    kick()
  }
  // phones: the fish lives above the text card
  const floorY = () => {
    if (!touch) return H
    const b = section.querySelector('.ch-body')
    return b ? b.getBoundingClientRect().top - section.getBoundingClientRect().top : H
  }
  // the cursor came back: forget the meal, take a few seconds before getting curious again
  const offRespawn = cursorBites.onRespawn(() => { bites = 0; mode = 'roam'; calm = 2.5; wander = a })

  const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from)) // shortest signed turn

  const frame = (now: number) => {
    raf = 0
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now
    W = section.clientWidth; H = section.clientHeight
    calm = Math.max(0, calm - dt)
    const floor = floorY()
    if (touch && hasPointer) { lure -= dt; if (lure <= 0) hasPointer = false }
    const mx = x + Math.cos(a) * MOUTH, my = y + Math.sin(a) * MOUTH // the mouth
    const bite = Math.hypot(px - mx, py - my), dist = bite
    const edible = touch ? hasPointer : hasPointer && !cursorBites.eaten

    // what it feels like doing (with hysteresis: notice close, forget far)
    if (mode === 'roam' && edible && calm === 0 && (touch || dist < NOTICE)) mode = 'follow'
    else if ((mode === 'follow' || mode === 'eat') && (!edible || (!touch && dist > FORGET))) {
      mode = !touch && cursorBites.eaten ? 'sated' : 'roam'; wander = a // a half-eaten cursor stays half-eaten: only a click mends it
    }
    // latch on when the mouth is there — or, close in, when the target is right ahead (a fish never orbits its food)
    const ahead = Math.abs(turn(a, Math.atan2(py - y, px - x))) < 0.6 && Math.hypot(px - x, py - y) < MOUTH + 14
    if (mode === 'follow' && (bite < 16 * k + 4 || ahead)) { mode = 'eat'; sinceBite = BITE_EVERY * 0.6 }
    if (mode === 'eat' && bite > 46) mode = 'follow' // it pulled away: chase
    if (mode === 'sated' && (touch ? calm === 0 : !cursorBites.eaten)) mode = 'roam'

    let want = a, targetSpeed = 52 * k, turnRate = 1.6
    if (mode === 'follow') {
      // aim the mouth (not the centre) at the cursor; faster when it's far
      want = Math.atan2(py - y, px - x); turnRate = 4
      targetSpeed = Math.min(300 * k, (touch ? 28 : 80 * k) + bite * 1.5) // slows as it closes in
    } else if (mode === 'eat') {
      // latched on: keep the mouth on the cursor and chew
      want = Math.atan2(py - y, px - x); turnRate = 6
      x += (px - Math.cos(a) * MOUTH - x) * Math.min(1, dt * 8)
      y += (py - Math.sin(a) * MOUTH - y) * Math.min(1, dt * 8)
      targetSpeed = 0
      sinceBite += dt
      if (sinceBite >= BITE_EVERY) {
        sinceBite = 0; chomp = 1
        if (touch) {
          // phones: three nibbles at the spot you tapped, then off it goes
          if (++nibbles >= NIBBLES) { mode = 'sated'; hasPointer = false; lure = 0; calm = 2.5; wander = a + Math.PI; speed = 90 * k }
        } else {
          bites = Math.min(BITE_COUNT, cursorBites.count + 1); cursorBites.set(bites) // always one more than what's gone
          if (bites >= BITE_COUNT) { mode = 'sated'; wander = a + Math.PI; speed = 90 } // gone: swim off, satisfied
        }
      }
    } else {
      if (mode === 'sated') { want = Math.atan2(y - py, x - px); targetSpeed = 85 * k; turnRate = 2.2 }
      else {
        // roam: a slowly drifting wish
        wander += (Math.sin(now / 1700) * 0.6 + Math.sin(now / 523) * 0.35) * dt
        want = wander
      }
      // nudged back toward the middle near the edges
      const top = touch ? 96 : margin + 40
      const edge = x < margin || x > W - margin || y < top || y > floor - margin
      if (edge) { want = Math.atan2((touch ? (top + floor) / 2 : H * 0.55) - y, W * (touch ? 0.5 : 0.6) - x); wander = a; turnRate = Math.max(turnRate, 2) }
    }

    a += Math.max(-turnRate * dt, Math.min(turnRate * dt, turn(a, want)))
    speed += (targetSpeed - speed) * Math.min(1, dt * (targetSpeed > speed ? 5 : 2.6))
    x += Math.cos(a) * speed * dt; y += Math.sin(a) * speed * dt
    x = Math.max(10, Math.min(W - 10, x)); y = Math.max(10, Math.min(Math.max(20, floor - 10), y))

    // tail beats faster when it swims faster; the jaw snaps on each bite
    phase += dt * (4 + speed * 0.05 + (mode === 'eat' ? 6 : 0))
    tail.setAttribute('transform', `rotate(${Math.sin(phase) * (10 + speed * 0.05)} -30 0)`)
    chomp = Math.max(0, chomp - dt * 4)
    jaw.setAttribute('transform', `rotate(${Math.sin(chomp * Math.PI) * 26} 34 2)`)
    const lunge = Math.sin(chomp * Math.PI) * 9 * k
    // belly always down: mirror vertically when swimming leftward
    const flip = Math.cos(a) < 0 ? -1 : 1
    svg.style.transform = `translate(${x + Math.cos(a) * lunge - len / 2}px, ${y + Math.sin(a) * lunge - len * 0.22}px) rotate(${a}rad) scaleY(${flip})`

    if (visible && !document.hidden) raf = requestAnimationFrame(frame)
  }
  function kick() { if (!raf && visible) { last = 0; raf = requestAnimationFrame(frame) } }

  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) kick() })
  io.observe(section)
  const onVis = () => kick()
  addEventListener('pointermove', onMove, { passive: true })
  if (touch) addEventListener('pointerup', onTap, { passive: true })
  document.addEventListener('pointerleave', onLeave)
  document.addEventListener('visibilitychange', onVis)

  return () => {
    cancelAnimationFrame(raf); io.disconnect(); offRespawn()
    removeEventListener('pointermove', onMove); removeEventListener('pointerup', onTap)
    document.removeEventListener('pointerleave', onLeave)
    document.removeEventListener('visibilitychange', onVis)
    svg.remove()
  }
}

// dev only: the cursor and the fish share live state — never hot-swap one without the other, reload the page
if (import.meta.hot) import.meta.hot.accept(() => location.reload())
