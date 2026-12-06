import { useEffect, useRef, useState } from 'react'
import { heroProgress } from '@/lib/progressStore'
import { COPY, SCENES, SCENE_MIDPOINTS } from './timeline'
import './home.css'

/** Progress values photographed for the still version: each scene once its camera has settled. */
const STILLS = SCENE_MIDPOINTS

/** Which scene each copy block belongs to. */
const byScene = SCENES.map((s) => COPY.filter((b) => (b.win[0] < 0 ? 0 : b.win[1]) >= s.start && (b.win[0] < 0 ? 0 : b.win[1]) < s.end))

/**
 * prefers-reduced-motion (and no-WebGL) version: the same story as a plain sequence,
 * one still per scene with its copy, and simple fades. Stills are rendered once from the
 * same 3D world, so they always match the animated page.
 */
export default function HomeStatic({ withStills }: { withStills: boolean }) {
  const [stills, setStills] = useState<string[]>([])
  const root = useRef<HTMLDivElement>(null)

  // no pinned scene here, so the nav shows at full strength from the start
  useEffect(() => {
    heroProgress.set(1)
  }, [])

  useEffect(() => {
    if (!withStills) return
    let cancelled = false
    const portrait = window.innerWidth < window.innerHeight
    const c = document.createElement('canvas')
    Object.assign(c.style, { position: 'fixed', left: '-10000px', top: '0', width: portrait ? '720px' : '1600px', height: portrait ? '1200px' : '1000px' })
    document.body.appendChild(c)
    let world: { still: (p: number) => Promise<string>; dispose: () => void } | null = null
    import('./stage/Stage')
      .then(async ({ Stage }) => {
        if (cancelled) return
        world = await Stage.create(c, { mobile: portrait })
        if (cancelled) return world.dispose()
        const out: string[] = []
        for (const p of STILLS) {
          if (cancelled) return
          out.push(await world.still(p))
          setStills([...out])
        }
      })
      .catch(() => {})
      .finally(() => {
        world?.dispose()
        c.remove()
      })
    return () => {
      cancelled = true
    }
  }, [withStills])

  // simple fades as each scene enters
  useEffect(() => {
    const els = root.current?.querySelectorAll<HTMLElement>('.hss')
    if (!els) return
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && e.target.classList.add('is-in')),
      { threshold: 0.25 },
    )
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [])

  return (
    <div ref={root} className="hs-static" aria-label="How Preambl works">
      {SCENES.map((s, i) => (
        <section key={s.id} id={s.id === 'looks' ? 'technology' : undefined} className="hss">
          <div className="hss__img" aria-hidden>
            {stills[i] ? <img src={stills[i]} alt="" /> : null}
          </div>
          <div className="hss__copy">
            {byScene[i].map((b) => (
              <div key={b.id} className={`hs-block is-static ${b.title ? 'hs-block--intro' : ''}`}>
                {b.title ? <h1 className="hs-block__title">{b.title}</h1> : null}
                {b.lines.map((l) => (
                  <p key={l} className={b.title ? 'hs-block__lead' : 'hs-block__text'}>
                    {l}
                  </p>
                ))}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
