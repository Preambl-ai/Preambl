import { lazy, Suspense, useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { initLenis, getLenis } from './lib/lenis'
import { ScrollTrigger } from './lib/gsap'
import { usePrefersReducedMotion } from './lib/hooks'
import Nav from './components/Nav'
import Footer from './components/Footer'
import Home from './pages/Home'
import PageMetadata from './components/PageMetadata'

// The application pages carry 3D scenes, so each loads only when someone opens it.
const Robotics = lazy(() => import('./pages/Robotics'))
const Drones = lazy(() => import('./pages/Drones'))
const Instruments = lazy(() => import('./pages/Instruments'))

export default function App() {
  const reduced = usePrefersReducedMotion()
  const location = useLocation()

  useEffect(() => {
    initLenis(!reduced)
  }, [reduced])

  // Route change: reset scroll, refresh triggers after layout settles.
  useEffect(() => {
    const lenis = getLenis()
    if (location.hash) {
      const id = requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>(location.hash)
        if (el) (lenis ? lenis.scrollTo(el, { immediate: true }) : el.scrollIntoView())
        ScrollTrigger.refresh()
      })
      return () => cancelAnimationFrame(id)
    }
    lenis ? lenis.scrollTo(0, { immediate: true }) : window.scrollTo(0, 0)
    const t = setTimeout(() => ScrollTrigger.refresh(), 50)
    return () => clearTimeout(t)
  }, [location.pathname, location.hash])

  return (
    <>
      <PageMetadata />
      <Nav />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route
          path="/applications/robotics"
          element={
            <Suspense fallback={<div className="route-wait" />}>
              <Robotics />
            </Suspense>
          }
        />
        <Route
          path="/applications/drones"
          element={
            <Suspense fallback={<div className="route-wait" />}>
              <Drones />
            </Suspense>
          }
        />
        <Route
          path="/applications/instruments"
          element={
            <Suspense fallback={<div className="route-wait" />}>
              <Instruments />
            </Suspense>
          }
        />
        {/* Products page is gone; old links land on the home page */}
        <Route path="/products" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Home />} />
      </Routes>
      <Footer />
    </>
  )
}
