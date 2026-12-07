import type { CSSProperties } from 'react'
import type { ReactNode } from 'react'
import { Words } from './reveal'

function Split({ label, title, children, visual, flip }: { label: string; title: string; children: ReactNode; visual: ReactNode; flip?: boolean }) {
  return (
    <section className={`split ${flip ? 'split--flip' : ''}`}>
      <div className="container split__grid">
        <div className="split__copy">
          <p className="label" data-reveal>
            {label}
          </p>
          <h2 className="h-xl">
            <Words text={title} />
          </h2>
          <div className="split__text" data-reveal style={{ '--d': '0.2s' } as CSSProperties}>
            {children}
          </div>
        </div>
        <div className="split__visual" data-reveal style={{ '--d': '0.1s' } as CSSProperties}>
          {visual}
        </div>
      </div>
    </section>
  )
}

/** A camera frame: a scan passes over a dotted mug and a label appears. */
function ClassifyCard() {
  return (
    <div className="card vis">
      <div className="vis__bar">
        <span className="label">Camera</span>
        <span className="vis__live">
          <i /> Live
        </span>
      </div>
      <div className="classify">
        <svg viewBox="0 0 240 170" className="classify__img" aria-hidden>
          <defs>
            <pattern id="cl-holes" width="3.2" height="3.2" patternUnits="userSpaceOnUse">
              <path d="M0 0H3.2V3.2H0Z M1.6 0.65A0.95 0.95 0 1 0 1.6 2.55A0.95 0.95 0 1 0 1.6 0.65Z" fill="#050506" fillRule="evenodd" />
            </pattern>
            <linearGradient id="cl-grad" x1="0" y1="0" x2="0.4" y2="1">
              <stop offset="0" stopColor="#d9d0ff" />
              <stop offset="0.5" stopColor="#8b7cf6" />
              <stop offset="1" stopColor="#e07a4a" />
            </linearGradient>
          </defs>
          <g>
            <rect width="240" height="170" fill="#26262c" />
            <rect x="0" y="136" width="240" height="34" fill="#3a3a44" />
            <g fill="url(#cl-grad)">
              <path d="M84 50 H150 V122 Q150 136 136 136 H98 Q84 136 84 122 Z" />
              <path d="M150 62 H160 Q176 62 176 82 Q176 104 156 106 H150 V96 H154 Q166 95 166 82 Q166 72 158 72 H150 Z" />
            </g>
            <g fill="none" stroke="#b7a6ff" strokeWidth="3" strokeLinecap="round">
              <path d="M102 40 q-6 -8 0 -16 q6 -8 0 -16" />
              <path d="M117 40 q-6 -8 0 -16 q6 -8 0 -16" />
              <path d="M132 40 q-6 -8 0 -16 q6 -8 0 -16" />
            </g>
          </g>
          <rect width="240" height="170" fill="url(#cl-holes)" />
          <g className="classify__box" fill="none" stroke="#fff" strokeWidth="1.2">
            <path d="M76 52 V42 H86 M168 42 H180 V52 M180 128 V140 H168 M86 140 H76 V128" />
          </g>
        </svg>
        <div className="classify__scan" />
        <span className="classify__tag">mug</span>
      </div>
      <div className="vis__foot">
        <span className="label">Input</span>
        <span>Image</span>
        <span className="vis__arrow">→</span>
        <span className="label">Output</span>
        <span>“mug”</span>
      </div>
    </div>
  )
}

const ROWS = ['1010 0101 0110 1001', '0011 1100 1010 0101', '1001 0110 0101 1010', '0101 1010 0011 1100', '1100 0011 1001 0110', '0110 1001 1100 0011']

/** Memory and processor with weights shuttling between them. */
function FetchCard() {
  return (
    <div className="card vis vis--fetch">
      <div className="vis__bar">
        <span className="label">Most hardware</span>
        <span className="label">Every answer</span>
      </div>
      <div className="fetch">
        <div className="fetch__block">
          <span className="label">Memory</span>
          <div className="fetch__rows">
            {ROWS.map((r, i) => (
              <span key={i} style={{ '--i': i } as CSSProperties}>
                {r}
              </span>
            ))}
          </div>
        </div>
        <div className="fetch__bus" aria-hidden>
          {[0, 1, 2].map((k) => (
            <i key={k} className="fetch__pkt" style={{ '--k': k } as CSSProperties}>
              {ROWS[k].slice(0, 4)}
            </i>
          ))}
          <span className="fetch__rail" />
          <span className="fetch__rail fetch__rail--b" />
        </div>
        <div className="fetch__block fetch__cpu">
          <span className="label">Processor</span>
          <div className="fetch__grid">
            {Array.from({ length: 16 }, (_, i) => (
              <i key={i} style={{ '--i': i } as CSSProperties} />
            ))}
          </div>
        </div>
      </div>
      <div className="vis__glow" aria-hidden>
        <div className="haze" />
        <div className="dots" />
      </div>
    </div>
  )
}

export default function Story() {
  return (
    <>
      <Split label="01 · Inference" title="A Model Runs On A Chip." visual={<ClassifyCard />}>
        <p className="lead">
          When a robot or a camera looks at something and works out what it is, a model runs on a chip inside it. That step is called inference.
        </p>
        <p className="split__note">A device runs inference the whole time it is working, on the power it carries.</p>
      </Split>
      <Split label="02 · Weights" title="The Weights Have To Move." visual={<FetchCard />} flip>
        <p className="lead">
          The model is stored in memory as a very large set of numbers called weights. To produce an answer, the processor reads them from
          memory over and over again.
        </p>
        <p className="split__note">On most hardware, moving the weights costs more time and power than doing the math.</p>
      </Split>
    </>
  )
}
