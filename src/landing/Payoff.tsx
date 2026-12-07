import type { CSSProperties } from 'react'
import { Words } from './reveal'

/* A horizontal version of the circuit on the chip: input, eight gates with their weights, adders, one output. */
const BITS = [1, 0, 1, 0, 0, 1, 0, 1]
const GY = BITS.map((_, i) => 46 + i * 30)
const A1 = [0, 1, 2, 3].map((k) => (GY[2 * k] + GY[2 * k + 1]) / 2)
const A2 = [0, 1].map((k) => (A1[2 * k] + A1[2 * k + 1]) / 2)
const XY = (A2[0] + A2[1]) / 2
const BUS_X = 150
const GX = 330

const andGate = (y: number) => `M${GX} ${y - 11} V${y + 11} H${GX + 12} A13 11 0 0 0 ${GX + 12} ${y - 11} Z`

function route(i: number) {
  const y = GY[i]
  const a1 = A1[i >> 1]
  const a2 = A2[i >> 2]
  return `M60 ${XY} H${BUS_X} V${y - 5} H${GX} M${GX + 25} ${y} H420 V${a1} H520 M552 ${a1} H600 V${a2} H690 M724 ${a2} H770 V${XY} H850 M884 ${XY} H1100`
}

function Pulses() {
  return (
    <svg viewBox="0 0 1160 320" className="flow flow--pulse" aria-hidden>
      <g className="flow__pulse" fill="none">
        {GY.map((_, i) => (
          <path key={i} d={route(i)} pathLength={100} />
        ))}
      </g>
    </svg>
  )
}

function Flow() {
  return (
    <svg viewBox="0 0 1160 320" className="flow" aria-hidden>
      <g className="flow__wires" fill="none">
        <path d={`M60 ${XY} H${BUS_X}`} />
        <path d={`M${BUS_X} ${GY[0] - 5} V${GY[7] - 5}`} />
        {GY.map((y, i) => (
          <g key={i}>
            <path d={`M${BUS_X} ${y - 5} H${GX}`} />
            <path d={`M262 ${y + 5} H${GX}`} />
            <path d={`M${GX + 25} ${y} H420 V${A1[i >> 1]} H520`} />
          </g>
        ))}
        {A1.map((y, k) => (
          <path key={k} d={`M552 ${y} H600 V${A2[k >> 1]} H690`} />
        ))}
        {A2.map((y, k) => (
          <path key={k} d={`M724 ${y} H770 V${XY} H848`} />
        ))}
        <path d={`M884 ${XY} H1100`} />
      </g>
      <g className="flow__parts">
        <rect x="36" y={XY - 12} width="24" height="24" rx="2" />
        <rect x="1100" y={XY - 12} width="24" height="24" rx="2" />
        {GY.map((y, i) => (
          <path key={i} d={andGate(y)} />
        ))}
        {A1.map((y, k) => (
          <rect key={k} x="520" y={y - 14} width="32" height="28" rx="2" />
        ))}
        {A2.map((y, k) => (
          <rect key={k} x="690" y={y - 16} width="34" height="32" rx="2" />
        ))}
        <path d={`M850 ${XY - 18} Q868 ${XY - 18} 884 ${XY} Q868 ${XY + 18} 850 ${XY + 18} Q860 ${XY} 850 ${XY - 18} Z`} />
        <path d={`M843 ${XY - 18} Q853 ${XY} 843 ${XY + 18}`} fill="none" />
      </g>
      {/* weights, read top to bottom: 1010 0101 */}
      <g className="flow__bits">
        {GY.map((y, i) => (
          <rect key={i} x={BITS[i] ? 214 : 238} y={y + 1} width={BITS[i] ? 48 : 24} height="8" rx="1" />
        ))}
      </g>
      <g className="flow__labels">
        <text x="48" y={XY - 22} textAnchor="middle">INPUT</text>
        <text x="1112" y={XY - 22} textAnchor="middle">RESULT</text>
        <text x="238" y="26" textAnchor="middle">WEIGHTS</text>
        <text x={GX + 12} y="26" textAnchor="middle">AND</text>
        <text x="536" y="26" textAnchor="middle">ADD</text>
        <text x="707" y="26" textAnchor="middle">ADD</text>
        <text x="866" y="26" textAnchor="middle">XOR</text>
      </g>
    </svg>
  )
}

export default function Payoff() {
  return (
    <section className="payoff">
      <div className="container">
        <div className="payoff__head">
          <p className="label" data-reveal>
            04 · Signal path
          </p>
          <h2 className="h-xl">
            <Words text="No Weights To Fetch." />
          </h2>
          <p className="lead" data-reveal style={{ '--d': '0.2s' } as CSSProperties}>
            No weights to fetch means less waiting and less energy for each inference.
          </p>
        </div>
        <div className="card payoff__card" data-reveal style={{ '--d': '0.15s' } as CSSProperties}>
          <div className="vis__bar">
            <span className="label">Preambl</span>
            <span className="vis__live">
              <i /> Signal
            </span>
          </div>
          <div className="payoff__flow">
            <div>
              <Flow />
              <Pulses />
            </div>
          </div>
          <div className="payoff__foot">
            <div>
              <span className="tag">In</span>
              <p>The input signal passes through the gates, where each weight is already part of the circuit.</p>
            </div>
            <div>
              <span className="tag">Out</span>
              <p>The result comes out the other side.</p>
            </div>
          </div>
          <div className="vis__glow vis__glow--low" aria-hidden>
            <div className="haze" />
            <div className="dots" />
          </div>
        </div>
      </div>
    </section>
  )
}
