import type { MouseEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { scrollToTarget } from '@/lib/lenis'
import AppsMenu from './AppsMenu'
import Brand from './Brand'
import Button from './Button'
import { openContact } from './contact'
import ContactModal from './ContactModal'
import './Nav.css'

export default function Nav() {
  const location = useLocation()
  const navigate = useNavigate()

  const goTechnology = (e: MouseEvent) => {
    e.preventDefault()
    if (location.pathname !== '/') {
      navigate('/#technology')
      return
    }
    scrollToTarget('#technology')
  }

  return (
    <>
      <header className="nav">
        <div className="nav__bar">
          <Brand />
          <nav className="nav__links" aria-label="Primary">
            <a href="/#technology" onClick={goTechnology} className="nav__link nav__link--tech">
              Technology
            </a>
            <AppsMenu />
          </nav>
          <div className="nav__end">
            <Button size="sm" onClick={() => openContact()}>
              Contact
            </Button>
          </div>
        </div>
      </header>
      <ContactModal />
    </>
  )
}
