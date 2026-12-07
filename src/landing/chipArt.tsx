/**
 * Flat artwork for the faces of the chip stack. Everything here is drawn in a 100 x 100 box
 * and is deliberately generic: textbook gate symbols, a tiled die and a fan-out of traces.
 */

const hash = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return s - Math.floor(s)
}

/* ---------------- die: silicon tiles ---------------- */

const N = 6
const PITCH = 13.4
const TILE = 12.2
const ORIGIN = 50 - (PITCH * (N - 1) + TILE) / 2
const tiles = Array.from({ length: N * N }, (_, k) => {
  const r = Math.floor(k / N)
  const c = k % N
  return { x: ORIGIN + c * PITCH, y: ORIGIN + r * PITCH, tone: hash(r, c), k }
})

function DiePads() {
  const out = []
  for (let i = 0; i < 18; i++) {
    const t = 7 + i * (86 / 17)
    out.push(<rect key={`t${i}`} x={t - 0.9} y={3} width={1.8} height={1.8} />)
    out.push(<rect key={`b${i}`} x={t - 0.9} y={95.2} width={1.8} height={1.8} />)
    out.push(<rect key={`l${i}`} x={3} y={t - 0.9} width={1.8} height={1.8} />)
    out.push(<rect key={`r${i}`} x={95.2} y={t - 0.9} width={1.8} height={1.8} />)
  }
  return <g fill="rgba(200,190,255,0.55)">{out}</g>
}

export function DieArt() {
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      <defs>
        <pattern id="die-rows" width="1.6" height="1.15" patternUnits="userSpaceOnUse">
          <rect width="1.6" height="0.32" fill="rgba(183,166,255,0.22)" />
        </pattern>
      </defs>
      <rect x="1.2" y="1.2" width="97.6" height="97.6" fill="none" stroke="rgba(183,166,255,0.3)" strokeWidth="0.35" />
      <DiePads />
      {tiles.map((t) => (
        <g key={t.k}>
          <rect x={t.x} y={t.y} width={TILE} height={TILE} fill={`rgba(150,130,255,${0.05 + t.tone * 0.1})`} />
          <rect x={t.x + 0.8} y={t.y + 0.8} width={TILE - 1.6} height={TILE - 1.6} fill="url(#die-rows)" opacity={0.5 + t.tone * 0.5} />
          <rect x={t.x} y={t.y} width={TILE} height={TILE} fill="none" stroke="rgba(183,166,255,0.28)" strokeWidth="0.25" />
        </g>
      ))}
    </svg>
  )
}

/** Lit tiles, in two sets that cross-fade so the die looks busy. */
export function DieGlow({ set }: { set: 0 | 1 }) {
  const lit = tiles.filter((t) => hash(t.k, set + 3) > 0.68)
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      {lit.map((t) => (
        <g key={t.k}>
          <rect x={t.x - 1.2} y={t.y - 1.2} width={TILE + 2.4} height={TILE + 2.4} fill="rgba(139,124,246,0.12)" rx="1" />
          <rect x={t.x} y={t.y} width={TILE} height={TILE} fill="rgba(190,176,255,0.3)" />
        </g>
      ))}
    </svg>
  )
}

/* ---------------- circuit: generic gates ---------------- */

const BITS = [1, 0, 1, 0, 0, 1, 0, 1]
const GX = BITS.map((_, i) => 14 + i * 10.4)
const A1 = [0, 1, 2, 3].map((k) => (GX[2 * k] + GX[2 * k + 1]) / 2)
const A2 = [0, 1].map((k) => (A1[2 * k] + A1[2 * k + 1]) / 2)
const XC = (A2[0] + A2[1]) / 2
const BUS_Y = 23.5

/** Signal route for gate i: input pad, along the bus, down through each stage to the output pad. */
function route(i: number) {
  const x = GX[i] - 1.5
  const a1 = A1[i >> 1]
  const a2 = A2[i >> 2]
  return [
    `M8.5 ${BUS_Y} H${x} V30`,
    `M${x} 30 V37 H${GX[i]} V42 H${a1} V46`,
    `V52 V55 H${a2} V58 V64 V67 H${XC} V70 V77 V86 H91`,
  ].join(' ')
}

const andGate = (x: number) => `M${x - 3} 30 H${x + 3} V33.5 A3 3.5 0 0 1 ${x - 3} 33.5 Z`

function Wires() {
  return (
    <>
      <path d={`M8.5 ${BUS_Y} H92`} />
      {GX.map((x, i) => (
        <g key={i}>
          <path d={`M${x - 1.5} ${BUS_Y} V30`} />
          <path d={`M${x + 1.5} 18 V30`} />
          <path d={`M${x} 37 V42 H${A1[i >> 1]} V46`} />
        </g>
      ))}
      {A1.map((x, k) => (
        <path key={k} d={`M${x} 52 V55 H${A2[k >> 1]} V58`} />
      ))}
      {A2.map((x, k) => (
        <path key={k} d={`M${x} 64 V67 H${XC} V69`} />
      ))}
      <path d={`M${XC} 77 V86 H91`} />
    </>
  )
}

function Parts() {
  return (
    <>
      <rect x="3.5" y="21" width="5" height="5" />
      <rect x="91" y="83.5" width="5" height="5" />
      {GX.map((x, i) => (
        <path key={i} d={andGate(x)} />
      ))}
      {A1.map((x, k) => (
        <rect key={k} x={x - 3.5} y="46" width="7" height="6" />
      ))}
      {A2.map((x, k) => (
        <rect key={k} x={x - 4} y="58" width="8" height="6" />
      ))}
      <path d={`M${XC - 4} 70 Q${XC} 72.2 ${XC + 4} 70 Q${XC + 4} 74.5 ${XC} 77 Q${XC - 4} 74.5 ${XC - 4} 70 Z`} />
      <path d={`M${XC - 4} 68.6 Q${XC} 70.8 ${XC + 4} 68.6`} fill="none" />
    </>
  )
}

export function CircuitArt() {
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="circuit__art">
      {/* soft underlay so the lines read as light */}
      <g fill="none" stroke="rgba(139,124,246,0.22)" strokeWidth="1.6" strokeLinejoin="round">
        <Wires />
      </g>
      <g fill="none" stroke="rgba(200,190,255,0.85)" strokeWidth="0.4" strokeLinejoin="round">
        <Wires />
      </g>
      <g fill="rgba(20,16,38,0.95)" stroke="rgba(214,206,255,0.95)" strokeWidth="0.45" strokeLinejoin="round">
        <Parts />
      </g>
      {/* weights: eight bars reading 1010 0101 */}
      <g fill="rgba(236,232,255,0.95)">
        {GX.map((x, i) => (
          <rect key={i} x={x + 0.5} y={BITS[i] ? 6 : 12} width="2" height={BITS[i] ? 12 : 6} />
        ))}
      </g>
      <g fill="rgba(214,206,255,0.95)">
        {GX.map((x, i) => (
          <circle key={i} cx={x - 1.5} cy={BUS_Y} r="0.6" />
        ))}
      </g>
      <g className="circuit__labels" fill="rgba(200,190,255,0.75)">
        <text x="3.5" y="19.2">IN</text>
        <text x="91" y="81.6">OUT</text>
      </g>
    </svg>
  )
}

/** Pulses running from the input pad through every gate to the output. */
export function CircuitPulse() {
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="circuit__pulse">
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        {GX.map((_, i) => (
          <path key={i} d={route(i)} pathLength={100} />
        ))}
      </g>
    </svg>
  )
}

/* ---------------- substrate: copper fan-out ---------------- */

const INNER = Array.from({ length: 12 }, (_, k) => 18 + k * (64 / 11))
const OUTER = Array.from({ length: 12 }, (_, k) => 7 + k * (86 / 11))

function FanSide({ rot, hot }: { rot: number; hot?: number }) {
  return (
    <g transform={`rotate(${rot} 50 50)`}>
      {INNER.map((p, k) => {
        const o = OUTER[k]
        const on = k === hot
        return (
          <g key={k}>
            <path
              d={`M${p} 14.5 V11 L${o} 6.5 V3.6`}
              fill="none"
              stroke={on ? 'rgba(255,170,120,0.95)' : 'rgba(224,122,74,0.5)'}
              strokeWidth={on ? 0.6 : 0.42}
            />
            <rect x={p - 0.8} y="13.6" width="1.6" height="1.6" fill="rgba(224,122,74,0.75)" />
            <rect x={o - 1.3} y="1.2" width="2.6" height="2.6" rx="0.4" fill={on ? 'rgba(255,170,120,1)' : 'rgba(224,122,74,0.8)'} />
          </g>
        )
      })}
    </g>
  )
}

export function SubstrateArt() {
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      <defs>
        <pattern id="sub-hatch" width="2.2" height="2.2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="0.25" height="2.2" fill="rgba(255,255,255,0.06)" />
        </pattern>
      </defs>
      <rect x="13" y="13" width="74" height="74" fill="url(#sub-hatch)" stroke="rgba(255,255,255,0.12)" strokeWidth="0.3" />
      <FanSide rot={0} />
      <FanSide rot={90} hot={6} />
      <FanSide rot={180} />
      <FanSide rot={270} hot={5} />
      <g className="sub__labels" fill="rgba(255,190,150,0.85)">
        <text x="15.6" y="51">IN</text>
        <text x="79.6" y="51">OUT</text>
      </g>
    </svg>
  )
}
