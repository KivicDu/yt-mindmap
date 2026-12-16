import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import PaletteSelect from '../../components/PaletteSelect'
import ThemeToggle from '../../components/ThemeToggle'
import { useAuth } from '../../context/AuthContext'
import {
  HOME_COPY,
  HOME_LOCALES,
  normalizeHomeLocale,
  readHomeLocale,
  storeHomeLocale,
} from '../../lib/homeLocale'
import { syncUiLocale } from '../../lib/uiLocale'
import { applyRouteMetadata, getRouteMetadata } from '../../lib/seo'
import './ReferenceHome.css'

const SECTION_LINKS = ['#how', '#features', '#limits']

const FEATURE_DIAGRAMS = [
  <svg key="seek" viewBox="0 0 220 72" aria-hidden="true">
    <line x1="6" y1="44" x2="214" y2="44" stroke="currentColor" strokeWidth="2" />
    <line x1="34" y1="36" x2="34" y2="52" stroke="currentColor" strokeWidth="2" />
    <line x1="82" y1="36" x2="82" y2="52" stroke="currentColor" strokeWidth="2" />
    <line x1="130" y1="36" x2="130" y2="52" stroke="currentColor" strokeWidth="2" />
    <line x1="178" y1="36" x2="178" y2="52" stroke="currentColor" strokeWidth="2" />
    <circle cx="130" cy="44" r="9" fill="var(--home-signal)" />
    <path d="M127 39.5 136 44l-9 4.5Z" fill="var(--ink-inverse)" />
    <text x="6" y="66" fill="currentColor" fontSize="11" fontFamily="var(--home-mono)">
      11:24
    </text>
    <text x="214" y="66" fill="currentColor" fontSize="11" textAnchor="end" fontFamily="var(--home-mono)">
      1:02:31
    </text>
  </svg>,
  <svg key="quote" viewBox="0 0 220 72" aria-hidden="true">
    <line x1="6" y1="16" x2="128" y2="16" stroke="currentColor" strokeWidth="7" />
    <line x1="6" y1="34" x2="190" y2="34" stroke="currentColor" strokeWidth="3" />
    <line x1="6" y1="48" x2="150" y2="48" stroke="currentColor" strokeWidth="3" />
    <path d="m172 52 7 8 15-17" fill="none" stroke="var(--home-signal)" strokeWidth="4" />
  </svg>,
  <svg key="language" viewBox="0 0 220 72" aria-hidden="true">
    <rect x="6" y="8" width="54" height="26" fill="none" stroke="currentColor" strokeWidth="2" />
    <text x="33" y="26" fill="currentColor" fontSize="12" textAnchor="middle" fontFamily="var(--home-mono)">
      VI
    </text>
    <path d="M70 28h26l10 10" fill="none" stroke="currentColor" strokeWidth="2" />
    <path d="m100 31 7 7-10 2" fill="none" stroke="currentColor" strokeWidth="2" />
    <rect x="140" y="38" width="54" height="26" fill="none" stroke="var(--home-signal)" strokeWidth="2" />
    <text x="167" y="56" fill="currentColor" fontSize="12" textAnchor="middle" fontFamily="var(--home-mono)">
      EN
    </text>
    <line x1="6" y1="54" x2="118" y2="54" stroke="currentColor" strokeWidth="3" />
  </svg>,
  <svg key="recall" viewBox="0 0 220 72" aria-hidden="true">
    <path d="M38 40h34M72 40V22h34M72 40v18h34" fill="none" stroke="currentColor" strokeWidth="2" />
    <circle cx="26" cy="40" r="9" fill="currentColor" />
    <circle cx="118" cy="22" r="8" fill="var(--home-signal)" />
    <rect x="103" y="49" width="46" height="20" fill="var(--paper-2)" stroke="currentColor" strokeWidth="2" />
    <path d="m103 49 46 20M149 49l-46 20" stroke="currentColor" strokeWidth="1.5" />
  </svg>,
]

function Brand() {
  return (
    <>
      <img
        className="home__logo"
        src="/yt-mindmap-icon.png"
        alt=""
        width={30}
        height={30}
        aria-hidden="true"
      />
      <span className="home__wordmark">yt-mindmap</span>
    </>
  )
}

function Home() {
  const { status } = useAuth()
  const authed = status === 'authenticated'
  const [locale, setLocale] = useState(readHomeLocale)
  const [menuOpen, setMenuOpen] = useState(false)
  const headerRef = useRef<HTMLElement>(null)
  const copy = HOME_COPY[locale]

  const handleLocaleChange = (value: string) => {
    const nextLocale = normalizeHomeLocale(value)
    if (!nextLocale) return
    storeHomeLocale(nextLocale)
    syncUiLocale()
    setLocale(nextLocale)
    applyRouteMetadata(getRouteMetadata('/'), '/')
  }

  useEffect(() => {
    if (!menuOpen) return

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    const closeOutside = (event: MouseEvent) => {
      if (!headerRef.current?.contains(event.target as Node)) setMenuOpen(false)
    }

    document.addEventListener('keydown', closeOnEscape)
    document.addEventListener('mousedown', closeOutside)
    return () => {
      document.removeEventListener('keydown', closeOnEscape)
      document.removeEventListener('mousedown', closeOutside)
    }
  }, [menuOpen])

  return (
    <main className="home" dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <header className="home__header" ref={headerRef}>
        <div className="home__inner home__header-inner">
          <Link className="home__brand" to="/">
            <Brand />
          </Link>

          <nav className="home__nav" aria-label={copy.navigationLabel}>
            {copy.nav.map((label, index) => (
              <a key={label} href={SECTION_LINKS[index]}>
                {label}
              </a>
            ))}
          </nav>

          <div className="home__actions">
            <Link
              className={
                authed
                  ? 'home__button home__button--small home__button--dashboard'
                  : 'home__login'
              }
              to={authed ? '/dashboard' : '/login'}
            >
              {authed ? copy.dashboard : copy.login}
            </Link>
            {!authed && (
              <Link className="home__button home__button--small" to="/app">
                {copy.getStarted}
              </Link>
            )}
            <button
              className="home__menu-button"
              type="button"
              aria-expanded={menuOpen}
              aria-controls="home-mobile-menu"
              aria-label={menuOpen ? copy.closeLabel : copy.menuLabel}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                {menuOpen ? (
                  <path d="m5 5 10 10M15 5 5 15" />
                ) : (
                  <path d="M3.5 6h13M3.5 10h13M3.5 14h13" />
                )}
              </svg>
            </button>
          </div>

          {menuOpen && (
            <div className="home__mobile-menu" id="home-mobile-menu">
              <nav aria-label={copy.navigationLabel}>
                {copy.nav.map((label, index) => (
                  <a
                    key={label}
                    href={SECTION_LINKS[index]}
                    onClick={() => setMenuOpen(false)}
                  >
                    {label}
                  </a>
                ))}
              </nav>
              <Link to={authed ? '/dashboard' : '/login'} onClick={() => setMenuOpen(false)}>
                {authed ? copy.dashboard : copy.login}
              </Link>
              {!authed && (
                <Link className="home__button" to="/app" onClick={() => setMenuOpen(false)}>
                  {copy.getStarted}
                </Link>
              )}
            </div>
          )}
        </div>
      </header>

      <section className="home__hero" aria-labelledby="home-hero-title">
        <div className="home__inner home__hero-inner">
          <div className="home__hero-head">
            <h1 id="home-hero-title">{copy.heroTitle}</h1>
            <div className="home__hero-side">
              <p>{copy.heroDescription}</p>
              <div className="home__hero-actions">
                <Link className="home__button" to="/app">
                  {copy.getStarted}
                </Link>
                <a className="home__text-link" href="#demo">
                  {copy.heroSecondary}
                </a>
              </div>
            </div>
          </div>

          <figure className="home__hero-figure" id="demo">
            <div className="home__plate">
              <div className="home__plate-bar">
                <span className="home__plate-title">{copy.demo.lecture}</span>
                <span className="home__plate-time">{copy.demo.time}</span>
              </div>
              <div className="home__plate-canvas">
                <img
                  className="home__hero-map"
                  src="/home-workspace-map.png"
                  alt={copy.demoLabel}
                  width={1892}
                  height={760}
                  fetchPriority="high"
                />
                <div className="home__plate-quote">
                  <p>“{copy.demo.caption}”</p>
                  <span className="home__plate-quote-source">{copy.demo.channel}</span>
                </div>
              </div>
            </div>
            <figcaption className="home__hero-caption">
              <span>{copy.demoLabel}</span>
              <span>{copy.demo.trust}</span>
            </figcaption>
          </figure>
        </div>
      </section>

      <section className="home__section home__section--how" id="how" aria-labelledby="how-title">
        <div className="home__inner">
          <div className="home__section-head">
            <h2 id="how-title">{copy.howTitle}</h2>
            <p>{copy.howDescription}</p>
          </div>
          <ol className="steps">
            {copy.steps.map((step, index) => (
              <li key={step.title}>
                <span className="steps__number" aria-hidden="true">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <h3>{step.title}</h3>
                <p>{step.description}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section
        className="home__section home__section--features"
        id="features"
        aria-labelledby="features-title"
      >
        <div className="home__inner">
          <div className="home__section-head">
            <h2 id="features-title">{copy.featuresTitle}</h2>
          </div>
          <div className="features">
            {copy.features.map((feature, index) => (
              <article className={`feature feature--${index + 1}`} key={feature.title}>
                <div className="feature__copy">
                  <h3>{feature.title}</h3>
                  <p>{feature.description}</p>
                </div>
                <div className="feature__diagram">{FEATURE_DIAGRAMS[index]}</div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="home__limits" id="limits" aria-labelledby="limits-title">
        <div className="home__inner home__limits-inner">
          <div className="home__section-copy">
            <h2 id="limits-title">{copy.limitsTitle}</h2>
            <p>{copy.limitsDescription}</p>
          </div>
          <ul>
            {copy.limits.map((limit) => (
              <li key={limit}>{limit}</li>
            ))}
          </ul>
        </div>
      </section>

      <footer className="home__footer">
        <div className="home__inner">
          <p className="home__footer-lede">{copy.footerDescription}</p>

          <div className="home__footer-main">
            <nav className="home__footer-column" aria-label={copy.footerGroups[0]}>
              <p className="home__footer-group">{copy.footerGroups[0]}</p>
              {copy.productLinks.map((label, index) => (
                <a key={label} href={SECTION_LINKS[index]}>
                  {label}
                </a>
              ))}
            </nav>

            <nav className="home__footer-column" aria-label={copy.footerGroups[1]}>
              <p className="home__footer-group">{copy.footerGroups[1]}</p>
              {copy.accountLinks.map((label, index) => (
                <Link key={label} to={['/login', '/register', '/dashboard'][index]}>
                  {label}
                </Link>
              ))}
            </nav>

            <nav className="home__footer-column" aria-label={copy.footerGroups[2]}>
              <p className="home__footer-group">{copy.footerGroups[2]}</p>
              {copy.legalLinks.map((label, index) => (
                <Link key={label} to={['/privacy', '/terms', '/contact'][index]}>
                  {label}
                </Link>
              ))}
            </nav>
          </div>

          <div className="home__footer-bottom">
            <div className="home__footer-sign">
              <Link className="home__brand home__brand--footer" to="/">
                <Brand />
              </Link>
              <p>© 2026 yt-mindmap. {copy.copyright}</p>
            </div>
            <div className="home__controls" aria-label={copy.controlsLabel}>
              <label className="home__control">
                <span className="sr-only">{copy.languageLabel}</span>
                <select
                  aria-label={copy.languageLabel}
                  value={locale}
                  onChange={(event) => handleLocaleChange(event.currentTarget.value)}
                >
                  {HOME_LOCALES.map((option) => (
                    <option key={option.code} value={option.code}>
                      {option.name}
                    </option>
                  ))}
                </select>
              </label>
              <PaletteSelect
                label={copy.paletteLabel}
                paletteLabels={{
                  sage: copy.palettes[0],
                  slate: copy.palettes[1],
                  terracotta: copy.palettes[2],
                }}
              />
              <ThemeToggle
                labels={{ toDark: copy.themeToDark, toLight: copy.themeToLight }}
              />
            </div>
          </div>
        </div>
      </footer>
    </main>
  )
}

export default Home
