import { useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

/** Pages under Applications, in menu order. */
export const APPLICATIONS = [
  { to: '/applications/robotics', name: 'Robotics', text: 'A Preambl chip inside a robot' },
  { to: '/applications/drones', name: 'Drones', text: 'A Preambl chip inside a drone' },
  { to: '/applications/instruments', name: 'Instruments', text: 'Signals read at the sensor' },
] as const

/**
 * "Applications" in the nav: a button that opens a small panel of links.
 * Opens on click (and on hover with a mouse); closes on Escape, an outside click or navigation.
 */
export default function AppsMenu() {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const closeTimer = useRef(0)
  /** Set when hovering opened the panel, so the click that usually follows keeps it open. */
  const byHover = useRef(false)
  const id = useId()
  const { pathname } = useLocation()

  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    if (!open) byHover.current = false
  }, [open])

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  useEffect(() => () => window.clearTimeout(closeTimer.current), [])

  const hoverOpen = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    window.clearTimeout(closeTimer.current)
    if (!open) byHover.current = true
    setOpen(true)
  }
  const hoverClose = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(() => setOpen(false), 160)
  }

  const active = pathname.startsWith('/applications')

  return (
    <div ref={root} className={`apps ${open ? 'is-open' : ''}`} onPointerEnter={hoverOpen} onPointerLeave={hoverClose}>
      <button
        ref={button}
        type="button"
        className={`nav__link apps__button ${active ? 'is-active' : ''}`}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          const keep = byHover.current
          byHover.current = false
          setOpen((o) => keep || !o)
        }}
      >
        Applications
        <svg className="apps__chev" viewBox="0 0 10 6" aria-hidden>
          <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.2" />
        </svg>
      </button>
      <div id={id} className="apps__panel" hidden={!open}>
        <ul className="apps__list">
          {APPLICATIONS.map((a) => (
            <li key={a.to}>
              <Link to={a.to} className="apps__item" aria-current={pathname === a.to ? 'page' : undefined}>
                <span className="apps__name">{a.name}</span>
                <span className="apps__text">{a.text}</span>
                <span className="apps__arrow" aria-hidden>
                  →
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
