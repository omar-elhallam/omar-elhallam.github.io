/**
 * Glue between the document and the 3D world:
 * - turns the scroll position into a chapter progress t (0 … 6) and feeds the world;
 * - loads three.js only once the page is idle (the hero is already readable — it's plain HTML);
 * - marks the chapter on screen (.is-on → its text types in), switches the night mode,
 *   drives the depth ruler and the footer line;
 * - starts the chaptered scrolling (src/lib/motion.ts) on desktop.
 */
import { useEffect, useRef, useState } from 'react'
import { useLang } from '../i18n/lang'
import { hasFinePointer, idle, isLowPower, prefersReducedMotion } from '../lib/env'
import { chapterStops, onScrollLock, scrollToId, startScroll } from '../lib/motion'
import { askTilt, startTilt, tiltNeedsPermission } from '../lib/tilt'
import type { World } from '../world/world'

export function WorldLayer() {
  const { t } = useLang()
  const canvas = useRef<HTMLCanvasElement>(null)
  const ruler = useRef<HTMLElement>(null)
  const [chapter, setChapter] = useState(0)
  const [ids, setIds] = useState<string[]>([])
  // phones: a tiny haptic tick when you land on a new chapter (Android; ignored elsewhere)
  const lastCh = useRef(0)
  useEffect(() => {
    if (chapter === lastCh.current) return
    lastCh.current = chapter
    if (!hasFinePointer() && !prefersReducedMotion() && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(6)
  }, [chapter])
  const worldRef = useRef<World | null>(null)
  const [ready, setReady] = useState(false)
  // phones: tilt → parallax. iOS asks first (only from a tap on our chip); Android just works
  const [tilt, setTilt] = useState<'off' | 'ask' | 'on'>('off')
  useEffect(() => {
    if (!ready || hasFinePointer() || prefersReducedMotion() || typeof DeviceOrientationEvent === 'undefined') return
    if (tiltNeedsPermission()) { setTilt('ask'); return }
    setTilt('on')
  }, [ready])
  useEffect(() => {
    if (tilt !== 'on') return
    return startTilt((x, y) => worldRef.current?.setPointer(x, y))
  }, [tilt])
  // the user's pause control (WCAG 2.2.2): the scenery stops moving on its own, the camera still follows the scroll
  const [still, setStill] = useState(false)
  useEffect(() => { try { setStill(localStorage.getItem('still') === '1') } catch { /* private mode */ } }, [])
  useEffect(() => {
    worldRef.current?.setStill(still)
    try { localStorage.setItem('still', still ? '1' : '0') } catch { /* private mode */ }
  }, [still, ready])

  useEffect(() => {
    const root = document.documentElement
    root.classList.add('js-ch')
    const chapters = () => [...document.querySelectorAll<HTMLElement>('.chapter')]
    setIds(chapters().map(c => c.id))
    let world: World | null = null, raf = 0, cancelled = false, lastT = -1

    const progress = () => {
      raf = 0
      const stops = chapterStops()
      if (!stops.length) return
      const s = scrollY
      let i = 0
      while (i < stops.length - 1 && s >= stops[i + 1].top) i++
      // the camera rests on chapter i while you read through it (tall chapters), then travels
      // linearly over the stretch to the next one — the easing lives in the scroll move, not here
      const restEnd = stops[i].end, next = stops[i + 1]?.top ?? restEnd
      const t = Math.min(stops.length - 1, i + (next > restEnd ? Math.max(0, Math.min(1, (s - restEnd) / (next - restEnd))) : 0))
      if (Math.abs(t - lastT) > 1e-4) {
        lastT = t
        world?.setProgress(t)
        root.classList.toggle('is-night', t > 5.45)
        ruler.current?.style.setProperty('--ry', `${-((s * 0.35) % 120)}px`)
        setChapter(Math.round(t))
      }
    }
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(progress) }
    addEventListener('scroll', onScroll, { passive: true })
    addEventListener('resize', onScroll)
    progress()
    startScroll() // the wheel is owned from the very first gesture (no download: it's a few lines)

    // a chapter "arrives" when most of it is on screen: its title types in again each time
    // (or fills half the screen — a chapter taller than the viewport must still arrive)
    const io = new IntersectionObserver(entries => {
      for (const e of entries) (e.target as HTMLElement).classList.toggle('is-on', e.intersectionRatio >= 0.45 || e.intersectionRect.height >= innerHeight * 0.5)
    }, { threshold: [0, 0.2, 0.45, 0.6] })
    chapters().forEach(el => io.observe(el))

    // phones: a tap on the scene (not on the text, a link, a control) drops a ripple on the water
    let down: { x: number; y: number; t: number } | null = null
    const onDown = (e: PointerEvent) => { down = e.pointerType === 'mouse' ? null : { x: e.clientX, y: e.clientY, t: performance.now() } }
    const onUp = (e: PointerEvent) => {
      const d = down; down = null
      if (!d || !world || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10 || performance.now() - d.t > 450) return
      if ((e.target as Element).closest?.('.ch-body, header, dialog, a, button, input, .ch-rail')) return
      if (!world.ripple(e.clientX, e.clientY)) return
      const ring = document.createElement('i')
      ring.className = 'tap-ring'; ring.style.left = e.clientX + 'px'; ring.style.top = e.clientY + 'px'
      document.body.append(ring); setTimeout(() => ring.remove(), 1100)
    }
    if (!prefersReducedMotion()) { addEventListener('pointerdown', onDown, { passive: true }); addEventListener('pointerup', onUp, { passive: true }) }

    // pointer → a little camera parallax
    const onPointer = (e: PointerEvent) => world?.setPointer((e.clientX / innerWidth - 0.5) * 2, (e.clientY / innerHeight - 0.5) * 2)
    if (hasFinePointer() && !prefersReducedMotion()) addEventListener('pointermove', onPointer, { passive: true })

    // the heavy stuff waits: desktop → the first idle moment; touch screens → the first touch/scroll,
    // or a few quiet seconds (native scrolling runs off the main thread, so the build never janks it)
    const boot = async () => {
      if (booted) return
      booted = true
      wake.forEach(ev => removeEventListener(ev, boot))
      clearTimeout(timer)
      try {
        const { createWorld } = await import('../world/world')
        if (cancelled || !canvas.current) return
        const w = await createWorld(canvas.current, { reduced: prefersReducedMotion(), low: isLowPower() })
        if (cancelled || !canvas.current) { w.dispose(); return }
        world = w; worldRef.current = w
        lastT = -1; progress()
        setReady(true)
        canvas.current.classList.add('on')
        root.classList.add('has-world')
      } catch { /* no WebGL: the CSS fallback stays, the site works the same */ }
    }
    let booted = false, timer = 0
    const wake = ['pointerdown', 'touchstart', 'scroll', 'keydown'] as const
    const fine = hasFinePointer()
    // desktop: after the hero's intro has played (building + compiling during it would stutter it)
    idle(() => { if (cancelled) return; if (fine) timer = window.setTimeout(() => idle(() => { if (!cancelled) boot() }, 1500), 1100) }, 1200)
    const unlock = onScrollLock(locked => world?.pause(locked))
    const later = () => { timer = window.setTimeout(() => idle(() => { if (!cancelled) boot() }, 2000), 3500) }
    if (!fine) {
      wake.forEach(ev => addEventListener(ev, boot, { passive: true, once: true }))
      if (document.readyState === 'complete') later(); else addEventListener('load', later, { once: true })
    }

    return () => {
      cancelled = true
      unlock()
      clearTimeout(timer); removeEventListener('load', later); wake.forEach(ev => removeEventListener(ev, boot))
      removeEventListener('scroll', onScroll); removeEventListener('resize', onScroll); removeEventListener('pointermove', onPointer)
      removeEventListener('pointerdown', onDown); removeEventListener('pointerup', onUp)
      io.disconnect(); world?.dispose(); root.classList.remove('js-ch', 'has-world', 'is-night')
    }
  }, [])

  return (
    <>
      <div className="world" aria-hidden="true">
        <div className="world-fallback" />
        <canvas ref={canvas} />
      </div>
      <div className="grain" aria-hidden="true" />
      {/* phones: the chapter rail (the header menu is the accessible navigation; this is a shortcut for the thumb) */}
      <nav className="ch-rail" aria-hidden="true">
        {ids.map((id, i) => <button key={id} type="button" tabIndex={-1} aria-current={i === chapter || undefined} onClick={() => scrollToId(id)} />)}
      </nav>
      <aside ref={ruler} className="ruler" aria-hidden="true"><i /><b>{String(chapter).padStart(2, '0')} / 06</b></aside>
      <div className="chrome-foot" aria-hidden="true"><span>© 2026 Omar El Hallam</span><span>{t.ch.hint}</span><span>Casablanca · 33.59° N</span></div>
      {tilt === 'ask' && chapter === 0 && (
        <button type="button" className="tilt-chip mono" onClick={async () => setTilt(await askTilt() ? 'on' : 'off')}>
          <span aria-hidden="true">◎</span> {t.ch.tilt}
        </button>
      )}
      {ready && !prefersReducedMotion() && (
        <button type="button" className="still-toggle mono" aria-pressed={still} onClick={() => setStill(v => !v)}>
          <span aria-hidden="true">{still ? '▶' : '❚❚'}</span><span className="sr-only">{t.ch.still}</span>
        </button>
      )}
    </>
  )
}
