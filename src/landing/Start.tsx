import type { CSSProperties } from 'react'
import Button from '@/components/Button'
import { openContact } from '@/components/contact'
import { Words } from './reveal'

export default function Start() {
  return (
    <section className="start">
      <div className="container">
        <div className="start__panel" data-reveal>
          <div className="start__light" aria-hidden>
            <div className="haze" />
            <div className="dots" />
          </div>
          <div className="start__card">
            <span className="tag">05 · Where we are starting</span>
            <h2 className="h-xl">
              <Words text="Image Classification On FPGA." />
            </h2>
            <p className="lead" data-reveal style={{ '--d': '0.2s' } as CSSProperties}>
              We are starting with image classification, built and tested on FPGA.
            </p>
            <div data-reveal style={{ '--d': '0.3s' } as CSSProperties}>
              <Button onClick={() => openContact()}>Contact</Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
