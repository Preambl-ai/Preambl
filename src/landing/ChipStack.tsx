import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { gsap } from '@/lib/gsap'
import { useIsMobile, usePrefersReducedMotion } from '@/lib/hooks'
import LogoMark from '@/components/LogoMark'
import Wordmark from '@/components/Wordmark'
import { CircuitArt, CircuitPulse, DieArt, DieGlow, SubstrateArt } from './chipArt'
import { Words } from './reveal'

type Side = 'left' | 'right'

/** Bottom to top. Copy is conceptual on purpose: nothing here describes how the weights are built. */
const LAYERS: { id: string; tag: string; name: string; lead: string; text: string; side: Side }[] = [
  {
    id: 'sub',
    tag: 'Layer 01',
    name: 'Substrate',
    lead: 'Where signals come in and go out.',
    text: 'The input signal passes through the gates and the result comes out the other side.',
    side: 'left',
  },
  {
    id: 'cir',
    tag: 'Layer 02',
    name: 'Circuit',
    lead: 'Each weight is part of the circuit.',
    text: 'Nothing has to be loaded before the chip can compute.',
    side: 'right',
  },
  {
    id: 'die',
    tag: 'Layer 03',
    name: 'Die',
    lead: 'The silicon inside.',
    text: 'Preambl builds the weights into the chip itself.',
    side: 'left',
  },
  {
    id: 'lid',
    tag: 'Layer 04',
    name: 'The chip',
    lead: 'Each chip is built around one model.',
    text: 'Everything the model needs to run is inside this one part.',
    side: 'right',
  },
]

/* Geometry as fractions of the slab size S. Assembled, the lid sits on the substrate and hides the rest. */
const THICK = [0.05, 0.014, 0.03, 0.1]
const BASE = [0, 0.05, 0.066, 0.05]
const GAP = 0.5
const OPEN = [0, GAP, 2 * GAP, 3 * GAP]

/* Scroll beats, as progress through the pinned section */
const TILT: [number, number] = [0.05, 0.3]
const LIFT: [number, number][] = [[0, 0], [0.55, 0.71], [0.43, 0.59], [0.31, 0.47]]
const SHOW: [number, number][] = [[0.72, 0.8], [0.65, 0.73], [0.54, 0.62], [0.43, 0.51]]
/** Phones show one callout at a time: [in start, in end, out start, out end] */
const SOLO: [number, number, number, number][] = [
  [0.8, 0.84, 2, 2],
  [0.69, 0.72, 0.77, 0.8],
  [0.58, 0.61, 0.66, 0.69],
  [0.45, 0.49, 0.55, 0.58],
]

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x)
const seg = (p: number, [a, b]: [number, number]) => clamp01((p - a) / (b - a))
const smooth = (t: number) => t * t * (3 - 2 * t)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const win = (p: number, [a, b, c, d]: [number, number, number, number]) => smooth(seg(p, [a, b])) * (1 - smooth(seg(p, [c, d])))

function Slab({ kind, children }: { kind: string; children: ReactNode }) {
  return (
    <div className={`slab slab--${kind}`}>
      <div className="slab__side slab__side--n" />
      <div className="slab__side slab__side--e" />
      <div className="slab__side slab__side--s" />
      <div className="slab__side slab__side--w" />
      <div className="slab__top">
        {children}
        <i className="slab__anchor slab__anchor--w" />
        <i className="slab__anchor slab__anchor--e" />
      </div>
    </div>
  )
}

/**
 * The one chip on the page. A black plastic package turns from face-on to an angled view,
 * then comes apart into its layers while a callout explains each one.
 * Pure CSS 3D: four slabs with real side faces, driven by scroll position.
 */
export default function ChipStack() {
  const reduced = usePrefersReducedMotion()
  const mobile = useIsMobile()
  const root = useRef<HTMLElement>(null)

  useEffect(() => {
    const section = root.current
    if (!section) return
    const pin = section.querySelector<HTMLElement>('.chip__pin')!
    const rig = section.querySelector<HTMLElement>('.chip__rig')!
    const slabs = [...rig.querySelectorAll<HTMLElement>('.slab')]
    const anchors = slabs.map((s) => [s.querySelector<HTMLElement>('.slab__anchor--w')!, s.querySelector<HTMLElement>('.slab__anchor--e')!])
    const cards = [...section.querySelectorAll<HTMLElement>('.callout')]
    const leaders = [...section.querySelectorAll<SVGPathElement>('.leader')]
    const dots = [...section.querySelectorAll<SVGCircleElement>('.leader-dot')]
    const spec = section.querySelector<HTMLElement>('.lid__spec')!
    const hint = section.querySelector<HTMLElement>('.chip__hint')!
    const halo = section.querySelector<HTMLElement>('.chip__halo')!
    const live = section.querySelector<HTMLElement>('.chip__live')!

    let S = 0
    let W = 0
    let H = 0
    let cw = 300
    let heights: number[] = []
    let dirty = true
    const measure = () => {
      S = slabs[3].offsetWidth
      W = pin.clientWidth
      H = pin.clientHeight
      cw = Math.max(220, Math.min(300, W * 0.21))
      cards.forEach((c) => (c.style.width = mobile ? '' : `${cw}px`))
      heights = cards.map((c) => c.offsetHeight)
      dirty = true
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(pin)

    // A little life from the pointer: the chip leans toward it.
    let mx = 0
    let my = 0
    let tx = 0
    let ty = 0
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      tx = e.clientX / window.innerWidth - 0.5
      ty = e.clientY / window.innerHeight - 0.5
    }
    if (!reduced) window.addEventListener('pointermove', onMove, { passive: true })

    let lastP = -1
    let animating = false

    /** Poses the chip for progress p: tilt, lift each layer, place callouts and leader lines. */
    const apply = (p: number) => {
      const tilt = smooth(seg(p, TILT))
      const lift = LIFT.map((w, i) => (i === 0 ? 0 : smooth(seg(p, w))))
      const z = BASE.map((b, i) => (b + (OPEN[i] - b) * lift[i]) * S)
      const top = z[3] + THICK[3] * S
      const iso = mobile ? 0.7 : 0.72
      const sc = lerp(1, iso, tilt)
      const rx = 56 * tilt - my * lerp(10, 3, tilt)
      const ry = mx * 12 * (1 - tilt)
      const rz = -45 * tilt + mx * 6 * tilt

      rig.style.transform = `scale(${sc.toFixed(4)}) rotateY(${ry.toFixed(3)}deg) rotateX(${rx.toFixed(3)}deg) rotateZ(${rz.toFixed(3)}deg) translateZ(${(-top / 2).toFixed(2)}px)`
      slabs.forEach((s, i) => (s.style.transform = `translate3d(0,0,${z[i].toFixed(2)}px)`))
      spec.style.transform = `translate3d(${lerp(-38, 30, smooth(seg(p, [0, 0.32]))) + mx * 14}%,0,0)`
      hint.style.opacity = String(1 - smooth(seg(p, [0.02, 0.12])))
      halo.style.opacity = String(0.35 + 0.65 * lift[1] * 0.5 + 0.65 * lift[2] * 0.5)
      live.style.opacity = String(smooth(seg(p, [0.5, 0.6])))

      const pr = pin.getBoundingClientRect()
      LAYERS.forEach((L, i) => {
        const card = cards[i]
        const c = mobile ? win(p, SOLO[i]) : smooth(seg(p, SHOW[i]))
        card.style.opacity = c.toFixed(3)
        card.style.visibility = c > 0.002 ? 'visible' : 'hidden'
        if (mobile) {
          card.style.transform = `translate3d(0,${((1 - c) * 12).toFixed(1)}px,0)`
          return
        }
        const a = anchors[i][L.side === 'left' ? 0 : 1].getBoundingClientRect()
        const ax = a.left + a.width / 2 - pr.left
        const ay = a.top + a.height / 2 - pr.top
        const gut = Math.max(24, W / 2 - 640)
        const x = L.side === 'left' ? gut : W - gut - cw
        const h = heights[i]
        const cy = Math.min(Math.max(ay, 96 + h / 2), H - 24 - h / 2)
        card.style.transform = `translate3d(${x}px,${(cy - h / 2 + (1 - c) * 10).toFixed(1)}px,0)`
        const ex = L.side === 'left' ? x + cw : x
        leaders[i].setAttribute('d', `M${ex.toFixed(1)} ${cy.toFixed(1)} L${ax.toFixed(1)} ${ay.toFixed(1)}`)
        leaders[i].style.strokeDashoffset = (1 - c).toFixed(3)
        dots[i].setAttribute('cx', ax.toFixed(1))
        dots[i].setAttribute('cy', ay.toFixed(1))
        dots[i].style.opacity = smooth(seg(c, [0.6, 1])).toFixed(3)
      })
    }

    let warming = false
    const render = () => {
      if (warming) return
      const r = section.getBoundingClientRect()
      const near = r.bottom > -100 && r.top < window.innerHeight + 100
      if (!near) {
        if (animating) {
          animating = false
          section.classList.remove('is-live')
        }
        return
      }
      if (!animating) {
        animating = true
        section.classList.add('is-live')
      }
      const span = Math.max(1, r.height - window.innerHeight)
      const p = reduced ? 1 : clamp01(-r.top / span)
      mx += (tx - mx) * 0.06
      my += (ty - my) * 0.06
      const moving = Math.abs(tx - mx) + Math.abs(ty - my) > 0.0005
      if (!dirty && !moving && Math.abs(p - lastP) < 1e-5) return
      dirty = false
      lastP = p
      apply(p)
    }

    // Warm-up: shortly after load, show the open chip once, invisibly, behind the hero. The GPU builds
    // everything it needs for these layers then, instead of in the middle of the first scroll.
    let warmTimer = 0
    const startWarm = () => {
      if (reduced || section.getBoundingClientRect().top < window.innerHeight * 1.5) return
      warming = true
      // A transform, so moving the chip into view is not a layout shift.
      pin.style.transform = `translate3d(0,${(-pin.getBoundingClientRect().top).toFixed(0)}px,0)`
      pin.classList.add('is-warming')
      section.classList.add('is-live')
      apply(0.9)
      warmTimer = window.setTimeout(() => {
        warming = false
        pin.classList.remove('is-warming')
        pin.style.transform = ''
        section.classList.remove('is-live')
        animating = false
        dirty = true
      }, 900)
    }
    const warmDelay = window.setTimeout(startWarm, 700)

    gsap.ticker.add(render)
    render()
    return () => {
      gsap.ticker.remove(render)
      window.clearTimeout(warmDelay)
      window.clearTimeout(warmTimer)
      pin.classList.remove('is-warming')
      pin.style.transform = ''
      ro.disconnect()
      window.removeEventListener('pointermove', onMove)
    }
  }, [reduced, mobile])

  return (
    <section ref={root} id="technology" className={`chip ${reduced ? 'chip--static' : ''}`} aria-labelledby="chip-title">
      <div className="chip__pin">
        <div className="container chip__head">
          <p className="label" data-reveal>
            03 · The chip
          </p>
          <h2 id="chip-title" className="h-xl">
            <Words text="Inside A Preambl Chip" />
          </h2>
        </div>

        <div className="chip__halo" aria-hidden />
        <div className="chip__scene" aria-hidden>
          <div className="chip__rig">
            <Slab kind="sub">
              <div className="face substrate">
                <SubstrateArt />
              </div>
            </Slab>
            <Slab kind="cir">
              <div className="face circuit">
                <CircuitArt />
                <div className="chip__live">
                  <CircuitPulse />
                </div>
              </div>
            </Slab>
            <Slab kind="die">
              <div className="face die">
                <DieArt />
                <div className="die__glow die__glow--a">
                  <DieGlow set={0} />
                </div>
                <div className="die__glow die__glow--b">
                  <DieGlow set={1} />
                </div>
              </div>
            </Slab>
            <Slab kind="lid">
              <div className="face lid">
                <i className="lid__pin" />
                <div className="lid__marks">
                  <LogoMark className="lid__logo" />
                  <Wordmark className="lid__word" />
                </div>
                <span className="lid__code">PBL-1</span>
                <i className="lid__spec" />
              </div>
            </Slab>
          </div>
        </div>
        <p className="chip__hint label" aria-hidden>
          Scroll to open
        </p>

        <svg className="chip__leaders" aria-hidden>
          {LAYERS.map((L) => (
            <path key={L.id} className="leader" pathLength={1} />
          ))}
          {LAYERS.map((L) => (
            <circle key={L.id} className="leader-dot" r={3} />
          ))}
        </svg>

        <ol className="chip__callouts">
          {LAYERS.map((L) => (
            <li key={L.id} className={`callout callout--${L.side}`} style={{ visibility: 'hidden' } as CSSProperties}>
              <div className="callout__head">
                <span className="tag">{L.tag}</span>
                <span className="callout__name">{L.name}</span>
              </div>
              <p className="callout__lead">{L.lead}</p>
              <p className="callout__text">{L.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
