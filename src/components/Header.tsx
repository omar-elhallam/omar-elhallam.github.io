import { useEffect, useRef, useState } from 'react'
import { useLang } from '../i18n/lang'
import { scrollToId } from '../lib/motion'
import { useMagnetic } from '../lib/hooks'
import { SECTIONS } from '../data/site'

/** Veramen-style hairline bar: brand on the left, chapters, language, the ⌘K console. */
export function Header({ onMenu }: { onMenu: () => void }) {
  const { t, lang, setLang } = useLang()
  const [active, setActive] = useState<string | null>(null)
  const menuRef = useRef<HTMLButtonElement>(null)
  useMagnetic(menuRef, 0.25)

  useEffect(() => {
    const io = new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting) setActive(e.target.id)
    }, { rootMargin: '-45% 0px -50% 0px' })
    ;['top', ...SECTIONS].forEach(id => { const el = document.getElementById(id); if (el) io.observe(el) })
    return () => io.disconnect()
  }, [])

  const go = (id: string) => (e: React.MouseEvent) => { e.preventDefault(); scrollToId(id) }
  const navItems = SECTIONS.filter(s => s !== 'contact')

  return (
    <header className="site-header gx">
      <a href="#top" onClick={go('top')} className="brand" aria-label={t.ch.home}>
        <b>Omar El Hallam</b>
        <small>{t.hero.role}</small>
      </a>
      <nav aria-label={t.ch.mainNav} className="hidden lg:flex gap-7">
        {navItems.map(id => (
          <a key={id} href={`#${id}`} onClick={go(id)} className="nav-a mono" aria-current={active === id ? 'true' : undefined}>{t.nav[id]}</a>
        ))}
      </nav>
      <div className="flex items-center gap-4">
        <button type="button" className="mono" onClick={() => setLang(lang === 'fr' ? 'en' : 'fr')}>
          <span className={lang === 'fr' ? '' : 'opacity-70'}>FR</span>
          <span className="opacity-70"> / </span>
          <span className={lang === 'en' ? '' : 'opacity-70'}>EN</span>
          <span className="sr-only" lang={lang === 'fr' ? 'en' : 'fr'}> — {t.lang.switchTo}</span>
        </button>
        <a href="#contact" onClick={go('contact')} className="pill mono pill-contact" aria-current={active === 'contact' ? 'true' : undefined}>{t.nav.contact}</a>
        <button ref={menuRef} type="button" className="pill mono" onClick={onMenu} aria-haspopup="dialog">
          {t.nav.menu} <kbd aria-hidden="true">⌘K</kbd>
        </button>
      </div>
    </header>
  )
}
