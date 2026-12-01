/**
 * The board cursor — a tiny line-art surfboard (seen from above) whose nose sits on the pointer. It turns
 * to face the direction of travel with a little inertia and leaves a short foam wake; a click drops a
 * ripple. Over interactive elements it becomes a ring. Fine pointers only, never with reduced motion.
 * Vanilla DOM: zero React re-renders. Lives in the top-most open <dialog> so modals never hide it.
 */
// the hull sits under a mask: the fish (skills chapter) carves bites into it, nose first
const HULL = '<svg class="hull" viewBox="0 0 28 28" fill="none" stroke="#1A1A18" stroke-width="1.05" stroke-linejoin="round"><defs><mask id="hull-bites" maskUnits="userSpaceOnUse" x="0" y="0" width="28" height="28"><rect width="28" height="28" fill="#fff"/><g class="bites" fill="#000"></g></mask></defs><g mask="url(#hull-bites)"><path d="M14 2.2 C17.6 7.5 18.3 16 16.6 24.6 Q14 26 11.4 24.6 C9.7 16 10.4 7.5 14 2.2 Z" fill="rgba(250,248,244,.85)"/><path d="M14 3.6 V24.8" stroke="#BFA06A" stroke-width=".9"/><path d="M12.6 22.6 L11.8 25.4 M15.4 22.6 L16.2 25.4" stroke-width=".8"/></g></svg>'
/** bites, nose → tail: [cx, cy, r] in the hull's 28×28 box — the last ones swallow what's left */
const BITES = [[15.6, 3.4, 3.6], [12.2, 7.4, 4], [16, 11.6, 4.4], [12, 16, 4.8], [15.4, 20.6, 5.4], [14, 24.6, 6.5]]
const ANCHOR = '<svg class="anchor" viewBox="0 0 28 28" fill="none" stroke="#1A1A18" stroke-width="1"><circle cx="14" cy="14" r="6"/><path d="M14 4v3M14 21v3M4 14h3M21 14h3" stroke-width=".8"/><circle cx="14" cy="14" r="1.4" fill="#BFA06A" stroke="none"/></svg>'

// The old portfolio normalised angles with `%`, which keeps the sign in JS (-190 % 360 === -190),
// so the rocket sometimes spun the long way round. atan2(sin, cos) always gives the shortest turn.
const shortest = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))

let mounted = false
export let barrelRoll = () => {}
/** The fish's side of the cursor: take a bite (0 … BITE_COUNT), and hear about respawns. */
export const BITE_COUNT = BITES.length
const respawnFns = new Set<() => void>()
export const cursorBites = {
  set: (_n: number) => {},
  /** how many bites the cursor has taken right now (0 after every respawn) */
  count: 0,
  onRespawn: (fn: () => void) => { respawnFns.add(fn); return () => { respawnFns.delete(fn) } },
  eaten: false,
}

export function mountBoard() {
  if (mounted) return
  mounted = true
  const root = document.documentElement
  const ship = document.createElement('div')
  ship.className = 'ship'; ship.setAttribute('aria-hidden', 'true'); ship.innerHTML = HULL + ANCHOR
  ship.style.opacity = '0' // invisible until the mouse actually moves
  const cv = document.createElement('canvas')
  cv.className = 'ship-trail'; cv.setAttribute('aria-hidden', 'true')
  // The cursor lives in its own top-layer layer (a manual popover), re-raised above each dialog that opens.
  // It used to be moved *into* the open dialog, but the panels slide in with a transform, and a transformed
  // ancestor becomes the containing block of position:fixed — the cursor rode along with the sliding panel.
  const layer = document.createElement('div')
  layer.className = 'ship-layer'; layer.setAttribute('aria-hidden', 'true')
  const popover = typeof (layer as Partial<HTMLElement>).showPopover === 'function'
  if (popover) layer.setAttribute('popover', 'manual')
  layer.append(cv, ship)
  document.body.append(layer)
  if (popover) layer.showPopover()
  const ctx = cv.getContext('2d')!
  const dpr = Math.min(devicePixelRatio, 2)
  const size = () => { cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0) }
  size(); addEventListener('resize', size)

  let mx = -100, my = -100, x = mx, y = my, ang = 0, target = false, seen = false, roll = 0
  let dirty = false, sleeping = true, raf = 0
  const wake: { x: number; y: number; vx: number; vy: number; life: number }[] = []
  const rings: { x: number; y: number; r: number; life: number }[] = []

  const wakeUp = () => { if (sleeping) { sleeping = false; raf = requestAnimationFrame(tick) } }
  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return
    mx = e.clientX; my = e.clientY
    if (!seen) { seen = true; x = mx; y = my; root.classList.add('ship-on'); ship.style.opacity = '' }
    wakeUp()
  }, { passive: true })
  addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') { rings.push({ x, y, r: 3, life: 1 }); wakeUp() } })
  document.addEventListener('pointerover', e => {
    const el = e.target as Element
    target = !!el.closest?.('a, button, [role="button"], [role="tab"], [role="option"], summary, label, input, select, textarea')
    ship.classList.toggle('target', target)
    ship.classList.toggle('dark', root.classList.contains('is-night') || !!el.closest?.('.night-ch, .console, dialog.palette, .bg-night'))
  })
  document.addEventListener('pointerleave', () => { ship.style.opacity = '0' })
  document.addEventListener('pointerenter', () => { if (seen) ship.style.opacity = '' })
  const rehome = () => {
    if (popover) {
      // the last element shown wins the top layer: hide + show in the same task puts us back above the new dialog
      // (no frame is painted in between, so the cursor never blinks)
      layer.hidePopover(); layer.showPopover()
      return
    }
    // old browsers: live inside the top-most open dialog
    const open = document.querySelectorAll('dialog[open]')
    const host = (open[open.length - 1] as HTMLElement | undefined) ?? document.body
    if (layer.parentElement !== host) host.append(layer)
  }
  new MutationObserver(rehome).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] })

  barrelRoll = () => { roll = Math.PI * 4; wakeUp() }

  // ---- being eaten: bites in the mask, crumbs in the wake canvas; fully eaten → gone until the next click
  const bitesG = ship.querySelector('.bites')!
  let bites = 0
  cursorBites.set = n => {
    n = Math.max(0, Math.min(BITE_COUNT, Math.round(n)))
    if (n > bites) {
      for (let i = 0; i < 7; i++) {
        const a = Math.random() * Math.PI * 2, v = 0.6 + Math.random() * 1.4
        wake.push({ x: x + (Math.random() - 0.5) * 8, y: y + (Math.random() - 0.5) * 8, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1 })
      }
      wakeUp()
    }
    bites = n; cursorBites.count = n
    bitesG.innerHTML = BITES.slice(0, n).map(([cx, cy, r]) => `<circle cx="${cx}" cy="${cy}" r="${r}"/>`).join('')
    if (n >= BITE_COUNT && !cursorBites.eaten) { cursorBites.eaten = true; ship.classList.add('gone') }
  }
  // while eaten, the first click only brings the board back: it must not reach whatever is under it
  const swallow = (e: Event) => {
    // half-eaten: a click mends it (and still does whatever it was clicking)
    if (!cursorBites.eaten) {
      if (e.type === 'pointerdown' && bites > 0) {
        bites = 0; cursorBites.count = 0; bitesG.innerHTML = ''
        ship.classList.add('respawn'); setTimeout(() => ship.classList.remove('respawn'), 700)
        respawnFns.forEach(fn => fn())
      }
      return
    }
    e.preventDefault(); e.stopPropagation()
    if (e.type !== 'pointerdown') return
    cursorBites.eaten = false; bites = 0; cursorBites.count = 0; bitesG.innerHTML = ''
    ship.classList.remove('gone'); ship.classList.add('respawn')
    setTimeout(() => ship.classList.remove('respawn'), 700)
    rings.push({ x: mx, y: my, r: 3, life: 1 }, { x: mx, y: my, r: 10, life: 0.7 }); wakeUp()
    respawnFns.forEach(fn => fn())
    // eat the click that follows this pointerdown too
    addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation() }, { capture: true, once: true })
  }
  addEventListener('pointerdown', swallow, { capture: true })
  addEventListener('mousedown', swallow, { capture: true })

  function tick() {
    const dx = mx - x, dy = my - y, sp = Math.hypot(dx, dy)
    x += dx * 0.6; y += dy * 0.6
    if (target) ang += shortest(ang, 0) * 0.2
    else if (sp > 1.2) ang += shortest(ang, Math.atan2(dy, dx) + Math.PI / 2) * 0.15
    roll *= 0.94
    ship.style.transform = `translate3d(${x}px,${y}px,0) rotate(${ang + roll}rad)`

    if (sp > 3 && !target) {
      const sx = Math.sin(ang), cy = Math.cos(ang)
      for (const side of [-1, 1]) wake.push({ x: x - sx * 17 + cy * side * 2, y: y + cy * 17 + sx * side * 2, vx: cy * side * 0.25, vy: sx * side * 0.25, life: 1 })
    }
    if (wake.length || rings.length || dirty) {
      ctx.clearRect(0, 0, innerWidth, innerHeight)
      dirty = wake.length + rings.length > 0
      ctx.fillStyle = '#BFA06A'
      for (let i = wake.length - 1; i >= 0; i--) {
        const p = wake[i]; p.life -= 0.09; p.x += p.vx; p.y += p.vy
        if (p.life <= 0) { wake.splice(i, 1); continue }
        ctx.globalAlpha = p.life * 0.65; ctx.fillRect(p.x, p.y, 1.2, 1.2)
      }
      ctx.strokeStyle = '#BFA06A'; ctx.lineWidth = 1
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i]; r.life -= 0.025; r.r += 1.6
        if (r.life <= 0) { rings.splice(i, 1); continue }
        ctx.globalAlpha = r.life * 0.8; ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, 6.283); ctx.stroke()
      }
      ctx.globalAlpha = 1
    }
    // Go to sleep when nothing moves: zero CPU while the user reads.
    if (sp < 0.1 && !wake.length && !rings.length && !dirty && Math.abs(roll) < 0.001) { sleeping = true; return }
    raf = requestAnimationFrame(tick)
  }
  void raf
}

// dev only: the cursor and the fish share live state — never hot-swap one without the other, reload the page
if (import.meta.hot) import.meta.hot.accept(() => location.reload())
