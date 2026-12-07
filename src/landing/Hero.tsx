import { useEffect, useRef, type CSSProperties } from 'react'
import Button from '@/components/Button'
import { openContact } from '@/components/contact'
import { scrollToTarget } from '@/lib/lenis'
import { usePrefersReducedMotion } from '@/lib/hooks'
import { startGlyphField } from './glyphField'
import { Words } from './reveal'

const d = (s: number) => ({ '--d': `${s}s` }) as CSSProperties

export default function Hero() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const tint = useRef<HTMLDivElement>(null)
  const reduced = usePrefersReducedMotion()

  useEffect(() => {
    if (!canvas.current) return
    return startGlyphField(canvas.current, tint.current, { still: reduced })
  }, [reduced])

  return (
    <section className="hero">
      <div className="hero__field" aria-hidden>
        <canvas ref={canvas} />
        <div ref={tint} className="hero__tint">
          <div className="hero__glow" />
        </div>
        <div className="hero__bands" />
      </div>
      <div className="hero__haze" aria-hidden />
      <div className="container hero__inner">
        <p className="label" data-reveal>
          AI inference hardware
        </p>
        <h1 className="h-hero hero__title">
          <Words text="The Model" delay={0.1} />{' '}
          <br />
          <Words text="Is The Chip." delay={0.22} />
        </h1>
        <p className="lead hero__lead" data-reveal style={d(0.35)}>
          Preambl builds hardware for fast, efficient AI inference. The weights are built into the chip itself.
        </p>
        <div className="hero__actions" data-reveal style={d(0.5)}>
          <Button onClick={() => openContact()}>Contact</Button>
          <Button variant="ghost" icon="↓" onClick={() => scrollToTarget('#technology')}>
            See inside the chip
          </Button>
        </div>
        <div className="hero__row" data-reveal style={d(0.65)}>
          <span className="label">Starting with</span>
          <span>Image classification</span>
          <span>FPGA</span>
        </div>
      </div>
    </section>
  )
}
