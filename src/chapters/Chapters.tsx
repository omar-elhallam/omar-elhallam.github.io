/**
 * The seven chapters. Each is one screen: the text on the left, the 3D surf world behind (see world.ts).
 * Long-form content opens in right-hand panels ("open"), like veramen.com — the page itself stays a
 * plain, pre-rendered document (SEO, keyboard, screen readers).
 */
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type HTMLAttributes, type ReactNode, type Ref } from 'react'
import { useLang } from '../i18n/lang'
import { site } from '../data/site'
import { projects } from '../data/projects'
import { education, experience, orgName, type Step } from '../data/journey'
import { pillars } from '../data/expertise'
import { languages, others, skills } from '../data/skills'
import { getConditions, type Conditions } from '../lib/conditions'
import { hasFinePointer, idle, prefersReducedMotion } from '../lib/env'
import portrait from '../assets/img/omar-portrait.webp'
import surfRide640 from '../assets/img/surf-ride-640.webp'
import surfRide1200 from '../assets/img/surf-ride-1200.webp'
import surfBoard from '../assets/img/surf-board-440.webp'
import { scrollToId, stopScroll } from '../lib/motion'
import { dragToClose } from '../lib/sheetDrag'

const CaseStudy = lazy(() => import('../components/CaseStudy'))
const SurfSession = lazy(() => import('../components/surf/SurfSession'))

const d = (s: number) => ({ ['--d' as string]: `${s}s` }) as CSSProperties
const n2 = (n: number) => String(n).padStart(2, '0')
/** "**word**" in a text → a highlighted keyword */
const marked = (s: string) => s.split('**').map((part, i) => i % 2 ? <mark key={i} className="hl">{part}</mark> : part)

/**
 * A title that types in letter by letter (screen readers get the plain text via aria-label).
 * `split="words"` (hero) keeps each word in one element: Chrome scores LCP per text-bearing
 * element, so per-letter spans would make the h1 the smallest candidate on the page.
 */
export function Title({ text, em, as: Tag = 'h2', className = 'ch-title', id, split = 'chars' }: { text: string; em?: string; as?: 'h1' | 'h2'; className?: string; id?: string; split?: 'chars' | 'words' }) {
  let c = 0
  const words = (s: string, italic: boolean) => s.split(/(\s+)/).map((w, i) => {
    if (!w) return null
    if (/^\s+$/.test(w)) return ' '
    const chars = split === 'words'
      ? <span className="chr" style={{ ['--c' as string]: String((c += 5) - 5) } as CSSProperties}>{w}</span>
      : [...w].map((ch, k) => <span key={k} className="chr" style={{ ['--c' as string]: String(c++) } as CSSProperties}>{ch}</span>)
    return <span key={`${italic}-${i}`} className="chw">{italic ? <em>{chars}</em> : chars}</span>
  })
  const textPart = words(text, false) // first: it advances the stagger counter `c`
  // in word mode the italic part stays one unit: it wraps as "Omar / El Hallam", never "Omar El / Hallam"
  const emPart = em && (split === 'words'
    ? <span className="chw"><em><span className="chr" style={{ ['--c' as string]: String(c) } as CSSProperties}>{em.trim()}</span></em></span>
    : words(em, true))
  return (
    <Tag id={id} className={className} aria-label={text + (em ?? '')}>
      <span aria-hidden="true">{textPart}{emPart}</span>
    </Tag>
  )
}

/**
 * The text block of a chapter. Desktop: a plain column. Phones (≤ 760 px): a card at the bottom of the screen,
 * the 3D scene above it. When the text is longer than the card, the card is a sheet: it shows the start
 * (the "peek"), and its handle — tap, or drag up — opens it to almost full height, with its own scroll.
 * Drag down (or swipe down from the top of the text) to close. All the text stays in the HTML either way.
 */
const PHONE = '(max-width: 760px)'
function ChBody({ className = '', children, innerRef, peek = 0.46, onSheet, ...rest }: HTMLAttributes<HTMLDivElement> & { innerRef?: Ref<HTMLDivElement>; peek?: number; onSheet?: (open: boolean) => void }) {
  const { t } = useLang()
  const box = useRef<HTMLDivElement | null>(null)
  const inner = useRef<HTMLDivElement>(null)
  const [fits, setFits] = useState(true) // the server and desktop: no sheet
  const [open, setOpen] = useState(false)
  const setRef = (el: HTMLDivElement | null) => {
    box.current = el
    if (typeof innerRef === 'function') innerRef(el); else if (innerRef) (innerRef as { current: HTMLDivElement | null }).current = el
  }

  // does the text fit in the peek? (re-measured on resize and when the language changes the text)
  useLayoutEffect(() => {
    const mq = matchMedia(PHONE)
    const measure = () => {
      const b = box.current, c = inner.current
      if (!b || !c) return
      if (!mq.matches) { setFits(true); setOpen(false); return }
      const px = Math.round(innerHeight * peek)
      b.style.setProperty('--peek', px + 'px')
      // the text's own height (not the sheet's: once it is a sheet, scrollHeight is at least the sheet height)
      const top = c.getBoundingClientRect().top - c.scrollTop
      let h = 0
      for (const k of c.children) {
        const p = getComputedStyle(k).position
        if (p !== 'absolute' && p !== 'fixed') h = Math.max(h, k.getBoundingClientRect().bottom - top)
      }
      setFits(h + 40 <= px)
    }
    measure()
    const ro = new ResizeObserver(measure); if (inner.current) ro.observe(inner.current)
    addEventListener('resize', measure); mq.addEventListener('change', measure)
    return () => { ro.disconnect(); removeEventListener('resize', measure); mq.removeEventListener('change', measure) }
  }, [peek])

  const sheetCb = useRef(onSheet); sheetCb.current = onSheet
  useEffect(() => { sheetCb.current?.(open) }, [open])
  // open: the page holds still (and the world rests: it's hidden behind the sheet anyway)
  useEffect(() => {
    if (!open) return
    const root = document.documentElement
    root.classList.add('sheet-open'); stopScroll(true)
    const c = inner.current, section = box.current?.closest('.chapter')
    // a swipe down from the top of the text closes it
    let y0 = -1
    const ts = (e: TouchEvent) => { y0 = c && c.scrollTop <= 0 ? e.touches[0].clientY : -1 }
    const tm = (e: TouchEvent) => { if (y0 >= 0 && e.touches[0].clientY - y0 > 70) { y0 = -1; setOpen(false) } }
    c?.addEventListener('touchstart', ts, { passive: true }); c?.addEventListener('touchmove', tm, { passive: true })
    // leaving the chapter (header link, rail) closes it
    const io = new IntersectionObserver(([e]) => { if (e.intersectionRatio < 0.5) setOpen(false) }, { threshold: [0.5] })
    if (section) io.observe(section)
    return () => {
      root.classList.remove('sheet-open'); stopScroll(false); io.disconnect()
      c?.removeEventListener('touchstart', ts); c?.removeEventListener('touchmove', tm)
      if (c) c.scrollTop = 0
    }
  }, [open])

  // the handle: a tap toggles, a drag follows the finger and decides on release
  const drag = useRef<{ y: number; dy: number; moved: boolean } | null>(null)
  const moved = useRef(false)
  const handle = fits ? null : (
    <button type="button" className="sheet-handle" aria-expanded={open}
      onPointerDown={e => { drag.current = { y: e.clientY, dy: 0, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); box.current?.classList.add('dragging') }}
      onPointerMove={e => {
        const d = drag.current; if (!d) return
        d.dy = Math.max(-innerHeight, Math.min(innerHeight, e.clientY - d.y))
        if (Math.abs(d.dy) > 6) d.moved = true
        box.current?.style.setProperty('--drag', (open ? Math.max(0, d.dy) : Math.min(0, d.dy)) + 'px')
      }}
      onPointerUp={() => {
        const d = drag.current; drag.current = null
        box.current?.classList.remove('dragging'); box.current?.style.setProperty('--drag', '0px')
        moved.current = !!d?.moved
        if (d?.moved) { if (d.dy < -40) setOpen(true); else if (d.dy > 40) setOpen(false) }
      }}
      onPointerCancel={() => { drag.current = null; box.current?.classList.remove('dragging'); box.current?.style.setProperty('--drag', '0px') }}
      onClick={() => { if (moved.current) { moved.current = false; return } setOpen(o => !o) }}>
      <i aria-hidden="true" /><span className="mono">{open ? t.ch.less : t.ch.more}</span>
    </button>
  )
  return (
    <div ref={setRef} className={`ch-body ${className}`} data-sheet={fits ? undefined : open ? 'open' : 'peek'} {...rest}>
      {handle}
      {/* keyboard: tabbing into the hidden part of the text opens the sheet */}
      <div ref={inner} className="sheet-in" onFocusCapture={() => { if (!fits && !open) setOpen(true) }}>{children}</div>
    </div>
  )
}

function Chapter({ id, n, label, className = '', children, labelledBy, body }: { id: string; n: number; label: string; className?: string; children: ReactNode; labelledBy?: string; body?: HTMLAttributes<HTMLDivElement> & { innerRef?: Ref<HTMLDivElement>; onSheet?: (open: boolean) => void } }) {
  return (
    <section id={id} className={`chapter ${className}`} data-ch={n} aria-labelledby={labelledBy ?? `${id}-title`}>
      <ChBody {...body}>
        <p className="ch-label rv" style={d(0.1)}>{n2(n)} · {label}</p>
        {children}
      </ChBody>
    </section>
  )
}

/** Right-hand panel (native <dialog>): Esc / backdrop click / Close. */
export function Panel({ open, onClose, label, wide, children }: { open: boolean; onClose: () => void; label: string; wide?: boolean; children: ReactNode }) {
  const { t } = useLang()
  const ref = useRef<HTMLDialogElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current!
    if (open && !el.open) { el.showModal(); stopScroll(true) }
    if (!open && el.open) el.close()
  }, [open])
  // phones: a bottom sheet, pulled down by its bar to close
  useEffect(() => dragToClose(ref.current!, bar.current!, () => ref.current?.close()), [])
  return (
    <dialog ref={ref} className={`panel ${wide ? 'wide' : ''}`} aria-label={label}
      onClose={() => { stopScroll(false); onClose() }} onClick={e => { if (e.target === ref.current) ref.current?.close() }}>
      <div ref={bar} className="panel-bar">
        <span className="mono text-gold-ink">{label}</span>
        <button type="button" className="pill mono" onClick={() => ref.current?.close()} autoFocus>{t.ch.close} ✕</button>
      </div>
      <div className="panel-body no-scrollbar" data-own-scroll tabIndex={0} role="region" aria-label={label}>{open && children}</div>
    </dialog>
  )
}

/* ================================================================ 00 — hero (dawn, the ocean from above) */
export function HeroCh() {
  const { t, lang } = useLang()
  const [c, setC] = useState<Conditions | null>(null)
  const [me, setMe] = useState(false) // the portrait shows while the pointer is over the hero block
  useEffect(() => { idle(() => { getConditions().then(setC) }, 3000) }, [])
  useEffect(() => {
    if (hasFinePointer() || !matchMedia(PHONE).matches) return
    const id = setTimeout(() => setMe(true), prefersReducedMotion() ? 0 : 1900)
    return () => clearTimeout(id)
  }, [])
  const dirs = lang === 'fr' ? ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'] : ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']
  return (
    <section id="top" className="chapter ch-hero" data-ch={0} aria-labelledby="hero-title">
      <ChBody peek={0.66} onPointerEnter={e => { if (e.pointerType === 'mouse') setMe(true) }} onPointerLeave={e => { if (e.pointerType === 'mouse') setMe(false) }}>
        <p className="ch-label rv" style={d(0.05)}>00 · {site.spot.label} — 33.59° N · {t.hero.kicker}</p>
        <div className="hero-name" onClick={e => { if ((e.nativeEvent as PointerEvent).pointerType !== 'mouse') setMe(v => !v) }}>{/* touch: a tap on the name toggles it */}
          <Title as="h1" id="hero-title" className="ch-title ch-hero-title" text="Omar " em="El Hallam" split="words" />
        </div>
        <p className="mono text-muted mt-5 rv" style={d(0.7)}>{t.hero.role}</p>
        <p className="serif text-[clamp(22px,2vw,30px)] leading-[1.18] mt-3 max-w-[24ch] rv" style={d(0.8)}>
          {t.hero.lede[0]}<em className="text-gold-ink">{t.hero.lede[1]}</em>{t.hero.lede[2]}
        </p>
        <div className="flex flex-wrap gap-3 mt-7 rv" style={d(0.95)}>
          <a href="#work" className="btn btn-solid" onClick={e => { e.preventDefault(); scrollToId('work') }}>{t.hero.ctaWork} <span aria-hidden="true">↓</span></a>
          <a href={site.cv} className="btn" download>{t.hero.ctaCv}</a>
        </div>
        {/* small on purpose: the photo is a phone shot, it stays sharp at this size */}
        <img className="hero-me" data-on={me || undefined} src={portrait} width={228} height={734} alt="" decoding="async" loading="lazy" fetchPriority="low" />
        <p className="swell-line rv" style={d(1.1)}>
          <span className={`live-dot ${c ? 'on' : ''}`} aria-hidden="true" />
          {c ? `${t.bulletin.swell} ${c.hs.toFixed(1)} m · ${Math.round(c.tp)} s · ${dirs[Math.round(c.dir / 22.5) % 16]} · ${t.bulletin.wind} ${Math.round(c.wind)} kn ${c.kind} — ${t.ch.live}` : `${t.bulletin.title} — ${site.spot.label}`}
        </p>
      </ChBody>
    </section>
  )
}

/* ================================================================ 01 — about (the line-up) */
export function AboutCh() {
  const { t } = useLang()
  const [game, setGame] = useState(false)
  const [surf, setSurf] = useState(false)
  const [surfSeen, setSurfSeen] = useState(false) // the photos load on first open only
  const want = useRef(false) // what the pointer asks for right now (the first open waits for the decode)
  const block = useRef<HTMLDivElement>(null)
  const surfPop = useRef<HTMLDivElement>(null)
  const show = (on: boolean) => {
    want.current = on
    if (!on || surfSeen) { setSurf(on); return }
    // first time: mount the prints, let them decode, then open on a later frame so the reveal actually plays
    setSurfSeen(true)
    requestAnimationFrame(() => {
      const imgs = [...(surfPop.current?.querySelectorAll('img') ?? [])]
      Promise.all(imgs.map(i => i.decode().catch(() => {}))).then(() => requestAnimationFrame(() => setSurf(want.current)))
    })
  }
  useEffect(() => {
    if (!surf) return
    // touch: a tap outside the block (or Esc) puts the prints away
    const away = (e: PointerEvent) => { if (!block.current?.contains(e.target as Node)) show(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') show(false) }
    addEventListener('pointerdown', away); addEventListener('keydown', esc)
    return () => { removeEventListener('pointerdown', away); removeEventListener('keydown', esc) }
  }, [surf])
  const mouse = (e: { pointerType: string }) => e.pointerType === 'mouse'
  return (
    <Chapter id="about" n={1} label={t.about.index} body={{
      innerRef: block,
      onPointerEnter: e => { if (mouse(e)) show(true) },
      onPointerLeave: e => { if (mouse(e)) show(false) },
      // touch: a tap on the text toggles them (taps on links and buttons do their own thing)
      onClick: e => { if ((e.nativeEvent as PointerEvent).pointerType !== 'mouse' && !matchMedia(PHONE).matches && !(e.target as Element).closest('a, button')) show(!surf) },
      onSheet: o => { if (matchMedia(PHONE).matches) show(o) },
    }}>
      <Title id="about-title" text={t.about.title[0] + ' '} em={t.about.title[1]} />
      <p className="ch-text rv" style={d(0.55)}>{marked(t.about.body[1])}</p>
      <p className="ch-text rv !mt-3" style={d(0.65)}>{t.about.body[2]}</p>
      <dl className="facts rv" style={d(0.75)}>
        {t.about.facts.map(f => <div key={f.k}><dt>{f.k}</dt><dd>{f.v}</dd></div>)}
      </dl>
      <div ref={surfPop} className="surf-pop" data-open={surf || undefined} role="group" aria-label={t.about.surf.show} hidden={!surfSeen}>
        <figure className="sp-ride">
          <img src={surfRide1200} srcSet={`${surfRide640} 640w, ${surfRide1200} 1200w`} sizes="(max-width: 760px) 90vw, 440px" width={1200} height={627} alt={t.about.surf.ride} />
        </figure>
        <figure className="sp-board">
          <img src={surfBoard} width={440} height={960} alt={t.about.surf.board} />
        </figure>
        <p className="sp-note"><span className="mono">{t.about.surf.spot}</span>{t.about.surf.note}</p>
      </div>
      <button type="button" className="ch-cta rv" style={d(0.85)} onClick={() => setGame(true)} aria-haspopup="dialog">
        {t.ch.play} <span className="arr" aria-hidden="true">→</span>
      </button>
      <Panel open={game} onClose={() => setGame(false)} label={`${t.game.title} — Casablanca`} wide>
        <Suspense fallback={<div className="surf-stage" />}><SurfSession /></Suspense>
      </Panel>
    </Chapter>
  )
}

/* ================================================================ 02 — journey (along the pier) */
export function JourneyCh() {
  const { t, pick, lang } = useLang()
  const [open, setOpen] = useState<string | null>(null)
  const row = (s: Step) => (
    <li key={s.org + pick(s.when)}>
      <button type="button" className="jr-row" onClick={() => setOpen(s.org)} aria-haspopup="dialog">
        <span className="d">{pick(s.when)}{s.current && <span className="jr-now">● {t.journey.now}</span>}</span>
        <span className="t">{pick(s.title)}</span>
        <span className="o">{orgName(s, lang)} · {pick(s.place)}</span>
      </button>
    </li>
  )
  return (
    <section id="journey" className="chapter" data-ch={2} aria-labelledby="journey-title">
      <ChBody className="wide">
        <p className="ch-label rv" style={d(0.1)}>02 · {t.journey.index}</p>
        <Title id="journey-title" text={t.journey.title[0]} em={t.journey.title[1]} />
        <div className="jr-cols rv" style={d(0.5)}>
          <div><h3 className="jr-h">{t.journey.experience}</h3><ul>{experience.map(row)}</ul></div>
          <div><h3 className="jr-h">{t.journey.education}</h3><ul>{education.map(row)}</ul></div>
        </div>
        <button type="button" className="ch-cta rv" style={d(0.7)} onClick={() => setOpen('')} aria-haspopup="dialog">
          {t.ch.openJourney} <span className="arr" aria-hidden="true">→</span>
        </button>
      </ChBody>
      <Panel open={open !== null} onClose={() => setOpen(null)} label={`02 · ${t.journey.index}`}>
        <JourneyDetail focus={open} />
      </Panel>
    </section>
  )
}

function JourneyDetail({ focus }: { focus: string | null }) {
  const { t, pick, lang } = useLang()
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!focus) return
    // This runs before the parent Panel's effect calls showModal() (Preact defers useEffect to after a paint):
    // the dialog is still display:none, so wait frame by frame until it is open and laid out. Then set the
    // panel's own scrollTop (scrollIntoView would also nudge the page behind it), measured against the
    // scroller — the slide-in transform moves both alike.
    let raf = 0, tries = 0
    const go = () => {
      const el = ref.current?.querySelector<HTMLElement>(`[data-org="${CSS.escape(focus)}"]`)
      const box = ref.current?.closest<HTMLElement>('.panel-body')
      if (!el || !box) return
      if (!box.clientHeight) { if (++tries < 30) raf = requestAnimationFrame(go); return }
      box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - 24
    }
    raf = requestAnimationFrame(go)
    return () => cancelAnimationFrame(raf)
  }, [focus])
  const block = (title: string, steps: Step[]) => (
    <section className="mb-14">
      <h3 className="mono text-gold-ink mb-6">{title}</h3>
      <ol className="space-y-9">
        {steps.map(s => (
          <li key={s.org + pick(s.when)} data-org={s.org} className="border-t border-line pt-5">
            <p className="mono text-muted">{pick(s.when)}{s.current && <span className="text-gold-ink ml-3">● {t.journey.now}</span>}</p>
            <h4 className="serif text-[clamp(26px,2.6vw,34px)] leading-[1.1] mt-2">{pick(s.title)}</h4>
            <p className="mt-1">{orgName(s, lang)} <span className="text-muted">· {pick(s.place)}</span></p>
            {s.points[lang].length > 0 && (
              <ul className="mt-4 space-y-1.5 text-muted text-[15.5px]">
                {s.points[lang].map(p => <li key={p} className="flex gap-3"><span className="text-gold" aria-hidden="true">—</span><span>{p}</span></li>)}
              </ul>
            )}
            {s.link && <a className="link-u mono text-gold-ink inline-block mt-3" href={s.link} target="_blank" rel="noopener">{t.journey.certificate} ↗</a>}
          </li>
        ))}
      </ol>
    </section>
  )
  return (
    <div ref={ref}>
      <Title text={t.journey.title[0]} em={t.journey.title[1]} className="ch-title mb-10" />
      {block(t.journey.experience, experience)}
      {block(t.journey.education, education)}
    </div>
  )
}

/* ================================================================ 03 — AI expertise (the wave stands up) */
export function ExpertiseCh() {
  const { t, pick } = useLang()
  return (
    <section id="expertise" className="chapter" data-ch={3} aria-labelledby="expertise-title">
      <ChBody className="wide">
        <p className="ch-label rv" style={d(0.1)}>03 · {t.expertise.index}</p>
        <Title id="expertise-title" text={t.expertise.title[0]} em={t.expertise.title[1]} />
        <div className="px-grid">
          {pillars.map((p, i) => (
            <div key={p.id} className="px rv" style={d(0.5 + i * 0.08)}>
              <p className="n">{n2(i + 1)}</p>
              <h3>{pick(p.title)}</h3>
              <p>{pick(p.summary)}</p>
            </div>
          ))}
        </div>
      </ChBody>
    </section>
  )
}

/* ================================================================ 04 — projects (inside the barrel) */
const HASH = '#projet-'
export function ProjectsCh() {
  const { t, pick, lang } = useLang()
  const [i, setI] = useState(0)
  const [open, setOpen] = useState<string | null>(null)
  const p = projects[i]
  const dir = useRef(0) // which way the last change went: the next card slides in from that side
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const go = useCallback((dd: number) => { dir.current = dd; setI(x => (x + dd + projects.length) % projects.length) }, [])

  // deep links: /#projet-cpu opens the case study directly
  useEffect(() => {
    const fromHash = () => {
      const id = location.hash.startsWith(HASH) ? location.hash.slice(HASH.length) : null
      const k = projects.findIndex(x => x.id === id)
      if (k >= 0) { setI(k); setOpen(id) } else setOpen(null)
      return k >= 0
    }
    // a cold deep link also lands on the Projects chapter, so closing the study leaves you there
    if (fromHash()) document.getElementById('work')?.scrollIntoView({ behavior: 'instant' })
    addEventListener('hashchange', fromHash)
    return () => removeEventListener('hashchange', fromHash)
  }, [])
  const show = (id: string | null) => {
    setOpen(id)
    history.replaceState(null, '', location.pathname + location.search + (id ? HASH + id : ''))
    if (id) setI(Math.max(0, projects.findIndex(x => x.id === id)))
  }
  const onKey = (e: React.KeyboardEvent) => {
    // the case study (a dialog) renders inside this section: its keys bubble here through the tree
    if ((e.target as HTMLElement).closest('dialog, input, textarea')) return
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1) } else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1) }
  }
  return (
    <section id="work" className="chapter" data-ch={4} aria-labelledby="work-title" onKeyDown={onKey}>
      <ChBody className="wide">
        <p className="ch-label rv" style={d(0.1)}>04 · {t.work.index}</p>
        <Title id="work-title" text={t.work.title[0]} em={t.work.title[1]} />
        <div className="pj-top rv" style={d(0.45)}>
          <span className="text-gold-ink">{n2(i + 1)} / {n2(projects.length)} · {t.work.filters[p.category]} · {pick(p.status)}</span>
          {p.year && <span className="text-muted">{p.year}</span>}
        </div>
        {/* a stable live region (the card itself is re-keyed, which screen readers do not announce) */}
        <p className="sr-only" aria-live="polite">{n2(i + 1)} / {n2(projects.length)} — {pick(p.title)}</p>
        <article key={p.id} className="pj-card" data-dir={dir.current || undefined}
          onTouchStart={e => { swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } }}
          onTouchEnd={e => {
            const s = swipe.current; swipe.current = null
            if (!s) return
            const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y
            if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) go(dx < 0 ? 1 : -1)
          }}>
          <h3 className="pj-title">{titleWithLink(pick(p.title), p, lang === 'fr' ? 'nouvel onglet' : 'new tab')}</h3>
          <p className="ch-text">{pick(p.problem)}</p>
          <p className="flex flex-wrap gap-2 mono mt-4">{p.stack.map(s => <span key={s} className="chip">{s}</span>)}</p>
        </article>
        <div className="pj-nav rv" style={d(0.6)}>
          <button type="button" className="round" onClick={() => go(-1)} aria-label={t.ch.prev}>←</button>
          <button type="button" className="round" onClick={() => go(1)} aria-label={t.ch.next}>→</button>
          <div className="pj-dots" role="group" aria-label={t.work.index}>
            {projects.map((x, k) => <button key={x.id} type="button" aria-current={k === i ? true : undefined} aria-label={pick(x.title)} onClick={() => setI(k)} />)}
          </div>
        </div>
        <button type="button" className="ch-cta rv" style={d(0.7)} onClick={() => show(p.id)} aria-haspopup="dialog">
          {t.ch.openCase} <span className="arr" aria-hidden="true">→</span>
        </button>
      </ChBody>
      {open && (
        <Suspense fallback={null}>
          <CaseStudy id={open} onClose={() => show(null)} onNavigate={show} />
        </Suspense>
      )}
    </section>
  )
}

/** A project can name the words of its title that link to the live site (Aleya Marrakech → its website). */
function titleWithLink(title: string, p: (typeof projects)[number], newTab: string) {
  const w = p.linkWord, i = w ? title.indexOf(w) : -1
  if (!p.link || !w || i < 0) return title
  return (
    <>
      {title.slice(0, i)}
      <a className="blue-link" href={p.link.href} target="_blank" rel="noopener noreferrer">{w}<span className="sr-only"> ({newTab})</span></a>
      {title.slice(i + w.length)}
    </>
  )
}

/* ================================================================ 05 — skills (the sea floor) */
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9+]/g, '')
const usage = (skill: string) => projects.filter(p => p.stack.some(s => norm(s) === norm(skill) || norm(s).startsWith(norm(skill)))).length
export function SkillsCh() {
  const { t, pick } = useLang()
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || prefersReducedMotion()) return
    const fine = hasFinePointer()
    if (!fine && !matchMedia(PHONE).matches) return // tablets: the text column covers the sea floor
    let stop: (() => void) | undefined, gone = false
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      io.disconnect()
      import('../fx/fish').then(m => { if (!gone) stop = m.mountFish(el, !fine) })
    }, { rootMargin: '50% 0px' })
    io.observe(el)
    return () => { gone = true; io.disconnect(); stop?.() }
  }, [])
  return (
    <section ref={ref} id="skills" className="chapter" data-ch={5} aria-labelledby="skills-title">
      <ChBody className="xwide">
        <p className="ch-label rv" style={d(0.1)}>05 · {t.skills.index}</p>
        <Title id="skills-title" text={t.skills.title[0]} em={t.skills.title[1]} />
        <p className="ch-text rv" style={d(0.4)}>{t.skills.intro}</p>
        <div className="sk-grid rv" style={d(0.55)}>
          {skills.map(g => (
            <div key={g.id}>
              <h3>{pick(g.label)}</h3>
              <ul>{g.items.map(s => { const u = usage(s); return <li key={s}>{s}{u > 0 && <sup title={t.skills.usedIn(u)}>{u}<span className="sr-only"> — {t.skills.usedIn(u)}</span></sup>}</li> })}</ul>
            </div>
          ))}
        </div>
        <p className="mono text-muted mt-6 rv leading-relaxed" style={d(0.7)}>
          {t.skills.others} — {others.join(' · ')}<br />{t.skills.languages} — {languages.map(l => pick(l)).join(' · ')}
        </p>
      </ChBody>
    </section>
  )
}

/* ================================================================ 06 — contact (night, stars, the lighthouse) */
export function ContactCh({ onCopied }: { onCopied: () => void }) {
  const { t } = useLang()
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try { await navigator.clipboard.writeText(site.email); setCopied(true); onCopied(); setTimeout(() => setCopied(false), 1800) } catch { location.href = `mailto:${site.email}` }
  }
  const rows: { k: string; v: string; href: string; ext?: boolean; dl?: boolean }[] = [
    { k: 'GitHub', v: 'github.com/omar-elhallam', href: site.github, ext: true },
    { k: 'LinkedIn', v: 'in/omar-abdelmoti-el-hallam', href: site.linkedin, ext: true },
    { k: t.contact.phone, v: site.phone, href: site.phoneHref },
    { k: t.contact.cv, v: 'CV_Omar_El_Hallam.pdf', href: site.cv, dl: true },
  ]
  return (
    <footer id="contact" className="chapter night-ch" data-ch={6} aria-labelledby="contact-title">
      <ChBody className="wide">
        <p className="ch-label rv" style={d(0.1)}>06 · {t.contact.index}</p>
        <Title id="contact-title" text={t.contact.title[0] + ' '} em={t.contact.title[1]} />
        <p className="ch-text rv" style={d(0.45)}>{t.contact.intro}</p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 mt-7 rv" style={d(0.55)}>
          <a href={`mailto:${site.email}`} className="c-mail link-u break-all">{site.email}</a>
          <button type="button" onClick={copy} className="pill mono border-[rgba(250,248,244,.35)]">{copied ? `${t.contact.copied} ✓` : t.contact.copy}</button>
        </div>
        <div className="mt-8 rv" style={d(0.65)}>
          {rows.map(r => (
            <div key={r.k} className="c-row">
              <span className="mono muted">{r.k}</span>
              <a href={r.href} className="link-u justify-self-start" {...(r.ext ? { target: '_blank', rel: 'noopener' } : {})} {...(r.dl ? { download: '' } : {})}>{r.v}</a>
              <span className="mono text-gold-soft" aria-hidden="true">{r.ext ? '↗' : r.dl ? '↓' : '→'}</span>
            </div>
          ))}
        </div>
        <p className="mono muted mt-8 rv" style={d(0.75)}>© 2026 Omar El Hallam — {t.contact.footer} · {t.contact.hint}</p>
      </ChBody>
    </footer>
  )
}
