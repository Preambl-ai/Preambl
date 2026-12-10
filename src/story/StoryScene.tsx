import { useEffect, useRef, useState } from 'react'
import { ScrollTrigger } from '@/lib/gsap'
import { getLenis } from '@/lib/lenis'
import { sceneProgress } from './progress'
import { useIsMobile } from '@/lib/hooks'
import { BITS, smoothstep } from './stage/math'
import Loader from './Loader'
import StoryStatic from './StoryStatic'
import type { Engine } from './stage/Engine'
import type { StoryConfig } from './types'
import './story.css'

/** Opacity of a copy block at progress p. A window starting below 0 is visible from the first frame. */
function blockAlpha(p: number, [a, b, c, d]: readonly [number, number, number, number]) {
  const inA = a < 0 ? 1 : smoothstep(a, b, p)
  return inA * (1 - smoothstep(c, d, p))
}

/** A pinned, scroll-driven 3D story: the canvas, its copy, labels, progress rail and loader. */
export default function StoryScene({ story }: { story: StoryConfig }) {
  const { copy: COPY, railSteps: RAIL_STEPS } = story
  const mobile = useIsMobile()
  const mobileRef = useRef(mobile)
  mobileRef.current = mobile

  const wrap = useRef<HTMLElement>(null)
  const pin = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const labelsRoot = useRef<HTMLDivElement>(null)
  const blocks = useRef<(HTMLDivElement | null)[]>([])
  const bars = useRef<(HTMLSpanElement | null)[]>([])
  const cue = useRef<HTMLDivElement>(null)

  const [fallback, setFallback] = useState(false)
  const [ready, setReady] = useState(false)
  const [loaded, setLoaded] = useState(false)

  // the world: created once per mobile/desktop tier
  useEffect(() => {
    const el = canvas.current
    const root = pin.current
    if (!el || !root || !labelsRoot.current) return
    let world: Engine | null = null
    let cancelled = false
    const updateLabels = story.mountLabels(labelsRoot.current, () => mobileRef.current)
    const cache = { blocks: COPY.map(() => -1), bars: RAIL_STEPS.map(() => -1), cue: -1, fade: -1 }

    const onFrame = (p: number, w: Engine) => {
      // copy: exactly one block at a time
      COPY.forEach((b, i) => {
        const a = blockAlpha(p, b.win)
        const r = Math.round(a * 1000) / 1000
        if (r === cache.blocks[i]) return
        cache.blocks[i] = r
        const node = blocks.current[i]
        if (!node) return
        node.style.opacity = String(r)
        node.style.transform = `translate3d(0, ${((1 - r) * 10).toFixed(2)}px, 0)`
        node.style.visibility = r > 0.001 ? 'visible' : 'hidden'
      })
      // progress rail: each bar lights as its step is passed; the 1-bits grow tall
      RAIL_STEPS.forEach((s, i) => {
        const lit = smoothstep(s - 0.012, s + 0.006, p)
        const r = Math.round(lit * 500) / 500
        if (r === cache.bars[i]) return
        cache.bars[i] = r
        const bar = bars.current[i]
        if (!bar) return
        bar.style.setProperty('--lit', String(r))
        bar.style.setProperty('--bit', String(BITS[i % BITS.length]))
      })
      const c = 1 - smoothstep(0.0, 0.014, p)
      if (c !== cache.cue && cue.current) {
        cache.cue = c
        cue.current.style.opacity = String(c)
      }
      const f = smoothstep(story.fadeOut[0], story.fadeOut[1], p)
      const fr = Math.round(f * 500) / 500
      if (fr !== cache.fade) {
        cache.fade = fr
        root.style.setProperty('--fade', String(fr))
      }
      updateLabels(p, w)
    }

    const mod = story.loadStage()
    // let the page and the intro copy (in its web font) paint before the GPU start-up blocks the main thread
    const fonts = Promise.race([document.fonts?.ready ?? Promise.resolve(), new Promise((r) => setTimeout(r, 1500))])
    // two frames: the first paints the text, the second lets that frame reach the screen
    const frame = () => new Promise((r) => requestAnimationFrame(r))
    const painted = fonts.then(frame).then(frame).then(() => new Promise((r) => setTimeout(r, 0)))
    Promise.all([mod, painted]).then(async ([Stage]) => {
      if (cancelled) return
      let w: Engine
      try {
        w = await Stage.create(el, { mobile, onReady: () => setReady(true), onFrame })
      } catch {
        if (!cancelled) setFallback(true)
        return
      }
      if (cancelled) return w.dispose()
      w.progress = () => sceneProgress.value
      if (import.meta.env.DEV) (window as unknown as { __stage: Engine }).__stage = w
      // compile shaders in the background first; the loader covers the wait
      await w.warm()
      if (cancelled) return w.dispose()
      world = w
      if (!document.hidden) w.start()
    })

    const onResize = () => world?.resize()
    const onVis = () => (document.hidden ? world?.stop() : world?.start())
    window.addEventListener('resize', onResize)
    document.addEventListener('visibilitychange', onVis)
    // stop drawing once the scene has scrolled away (the page bottom)
    const io = new IntersectionObserver(([e]) => (e.isIntersecting && !document.hidden ? world?.start() : world?.stop()), { threshold: 0 })
    io.observe(root)

    return () => {
      cancelled = true
      window.removeEventListener('resize', onResize)
      document.removeEventListener('visibilitychange', onVis)
      io.disconnect()
      world?.dispose()
      labelsRoot.current?.replaceChildren()
    }
  }, [mobile, story])

  // scroll -> master progress
  useEffect(() => {
    if (fallback) return
    sceneProgress.set(0)
    const st = ScrollTrigger.create({
      trigger: wrap.current,
      start: 'top top',
      end: 'bottom bottom',
      invalidateOnRefresh: true,
      onUpdate: (self) => sceneProgress.set(self.progress),
      onRefresh: (self) => sceneProgress.set(self.progress),
    })
    return () => {
      st.kill()
      sceneProgress.set(0)
    }
  }, [fallback])

  // hold scrolling until the scene is on screen, so the first scroll moves a visible camera
  useEffect(() => {
    if (fallback) return
    let raf = 0
    const apply = () => {
      const lenis = getLenis()
      if (!lenis) {
        raf = requestAnimationFrame(apply)
        return
      }
      if (loaded) {
        lenis.start()
        ScrollTrigger.refresh()
      } else lenis.stop()
    }
    apply()
    return () => {
      cancelAnimationFrame(raf)
      getLenis()?.start()
    }
  }, [loaded, fallback])

  // dev helper: jump to a progress value, e.g. __go(0.52)
  useEffect(() => {
    if (!import.meta.env.DEV) return
    ;(window as unknown as { __go: (p: number) => void }).__go = (p: number) => {
      const s = wrap.current
      if (!s) return
      const top = s.getBoundingClientRect().top + window.scrollY
      const y = top + p * (s.offsetHeight - window.innerHeight)
      const lenis = getLenis()
      if (lenis) lenis.scrollTo(y, { immediate: true, force: true })
      else window.scrollTo(0, y)
    }
  }, [])

  if (fallback) return <StoryStatic story={story} withStills={false} />
  const vh = mobile ? story.scrollVhMobile : story.scrollVh

  return (
    <section ref={wrap} className="hs" style={{ height: `calc(100svh + ${vh}vh)` }} aria-label={story.label}>
      <div ref={pin} className="hs__pin">
        <canvas ref={canvas} className="hs__canvas" aria-hidden />
        <div className="hs__scrim" aria-hidden />
        <div ref={labelsRoot} className="hs__labels" aria-hidden />
        <div className="hs__fade" aria-hidden />

        <div className="hs__copy">
          {COPY.map((b, i) => (
            <div
              key={b.id}
              ref={(n) => {
                blocks.current[i] = n
              }}
              className={`hs-block ${b.title ? 'hs-block--intro' : ''}`}
              style={i === 0 ? undefined : { opacity: 0, visibility: 'hidden' }}
            >
              {b.tag ? <span className="label hs-block__tag">{b.tag}</span> : null}
              {b.title ? <h1 className="hs-block__title">{b.title}</h1> : null}
              {b.lines.map((l) => (
                <p key={l} className={b.title ? 'hs-block__lead' : 'hs-block__text'}>
                  {l}
                </p>
              ))}
            </div>
          ))}
        </div>

        <div className="hs-rail" aria-hidden>
          {RAIL_STEPS.map((_, i) => (
            <span
              key={i}
              ref={(n) => {
                bars.current[i] = n
              }}
              className="hs-rail__bar"
            />
          ))}
        </div>

        <div ref={cue} className="hs-cue" aria-hidden>
          <span />
        </div>

        {!loaded ? <Loader ready={ready} onDone={() => setLoaded(true)} /> : null}
      </div>
    </section>
  )
}
