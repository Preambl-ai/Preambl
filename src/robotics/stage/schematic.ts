/**
 * The gate schematic and the comparison diagram, drawn to canvas. Generic textbook symbols only
 * (AND gates, full adders, an XOR); nothing here depicts how weights are implemented in silicon.
 */
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, SRGBColorSpace } from 'three'
import { RAIL_BITS } from '../timeline'
import { SCHEM } from './dims'

const SW = SCHEM.w
const SH = SCHEM.h

export const BAR_X = Array.from({ length: 8 }, (_, i) => -0.64 + i * 0.17 + (i >= 4 ? 0.09 : 0))
export const BAR_BOTTOM = 0.36
export const BUS_Y = 0.28
export const GATE_TOP = 0.2
export const GATE_BOT = 0.05


export type Pt = [number, number]
type Seg = { a: Pt; b: Pt; ta: number; tb: number }
type Shape = { path: (g: CanvasRenderingContext2D, px: (p: Pt) => Pt, s: number) => void; t0: number; t1: number; y0: number; y1: number; kind: 'gate' | 'box' }


/** Everything in the schematic, with the time the input signal reaches each point. */
export function layout() {
  const segs: Seg[] = [] // wires that carry the signal
  const weightWires: [Pt, Pt][] = [] // wires that hold a weight: static, never pulse
  const shapes: Shape[] = []
  const dots: Pt[] = []
  let t = 0
  const wire = (pts: Pt[], t0: number) => {
    let tt = t0
    for (let k = 1; k < pts.length; k++) {
      const d = Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1])
      segs.push({ a: pts[k - 1], b: pts[k], ta: tt, tb: tt + d })
      tt += d
    }
    return tt
  }

  // input bus, entering from the left
  const busStart: Pt = [-1.06, BUS_Y]
  const busEnd: Pt = [BAR_X[7] + 0.025, BUS_Y]
  wire([busStart, busEnd], 0)
  const tBus = (x: number) => x - busStart[0]

  // AND gates: one input from the weight above, one from the bus
  const gateOut: { x: number; t: number }[] = []
  BAR_X.forEach((x) => {
    weightWires.push([
      [x - 0.025, BAR_BOTTOM],
      [x - 0.025, GATE_TOP],
    ])
    const tIn = wire(
      [
        [x + 0.025, BUS_Y],
        [x + 0.025, GATE_TOP],
      ],
      tBus(x + 0.025),
    )
    dots.push([x + 0.025, BUS_Y])
    const tOut = tIn + (GATE_TOP - GATE_BOT)
    shapes.push({ path: andPath(x), t0: tIn, t1: tOut, y0: GATE_TOP, y1: GATE_BOT - 0.05, kind: 'gate' })
    gateOut.push({ x, t: tOut })
  })

  // adder tree: 8 -> 4 full adders -> 2 full adders -> XOR -> result
  const stage = (inputs: { x: number; t: number }[], yTop: number, h: number, w: number, kind: 'box' | 'xor') => {
    const out: { x: number; t: number }[] = []
    for (let j = 0; j < inputs.length; j += 2) {
      const A = inputs[j]
      const B = inputs[j + 1]
      const cx = (A.x + B.x) / 2
      const ta = wire(
        [
          [A.x, yTop + 0.1],
          [A.x, yTop + 0.05],
          [cx - w * 0.25, yTop + 0.05],
          [cx - w * 0.25, yTop],
        ],
        A.t,
      )
      const tb = wire(
        [
          [B.x, yTop + 0.1],
          [B.x, yTop + 0.05],
          [cx + w * 0.25, yTop + 0.05],
          [cx + w * 0.25, yTop],
        ],
        B.t,
      )
      const tIn = Math.max(ta, tb)
      const tOut = tIn + h
      shapes.push({
        path: kind === 'box' ? boxPath(cx, yTop, w, h) : xorPath(cx, yTop, w, h),
        t0: tIn,
        t1: tOut,
        y0: yTop,
        y1: yTop - h,
        kind: kind === 'box' ? 'box' : 'gate',
      })
      out.push({ x: cx, t: tOut })
    }
    return out
  }
  // gate outputs drop from GATE_BOT-0.05 (= 0.0) to the first stage at -0.1
  const s1 = stage(gateOut, -0.1, 0.1, 0.15, 'box')
  const s2 = stage(s1, -0.3, 0.1, 0.17, 'box')
  const s3 = stage(s2, -0.5, 0.1, 0.13, 'xor')
  // result leaves to the right
  const r = s3[0]
  const tEnd = wire(
    [
      [r.x, -0.6],
      [r.x, -0.64],
      [1.06, -0.64],
    ],
    r.t,
  )
  t = tEnd
  return { segs, weightWires, shapes, dots, tMax: t, gateOut, s1, s2, s3 }
}

// gate symbols, pointing down (inputs on top)
function andPath(x: number) {
  return (g: CanvasRenderingContext2D, px: (p: Pt) => Pt, s: number) => {
    const w = 0.1
    const [x0, y0] = px([x - w / 2, GATE_TOP])
    const [x1] = px([x + w / 2, GATE_TOP])
    const [, yb] = px([x, GATE_BOT])
    g.moveTo(x0, y0)
    g.lineTo(x1, y0)
    g.lineTo(x1, yb)
    g.arc((x0 + x1) / 2, yb, (x1 - x0) / 2, 0, Math.PI, false)
    g.closePath()
    // output stub
    const [, ys] = px([x, GATE_BOT - 0.05])
    g.moveTo((x0 + x1) / 2, yb + (x1 - x0) / 2)
    g.lineTo((x0 + x1) / 2, ys)
    void s
  }
}
function boxPath(cx: number, yTop: number, w: number, h: number) {
  return (g: CanvasRenderingContext2D, px: (p: Pt) => Pt) => {
    const [x0, y0] = px([cx - w / 2, yTop])
    const [x1, y1] = px([cx + w / 2, yTop - h])
    g.rect(x0, y0, x1 - x0, y1 - y0)
  }
}
function xorPath(cx: number, yTop: number, w: number, h: number) {
  return (g: CanvasRenderingContext2D, px: (p: Pt) => Pt) => {
    const [x0, y0] = px([cx - w / 2, yTop])
    const [x1] = px([cx + w / 2, yTop])
    const [xm, yb] = px([cx, yTop - h])
    const [, yc] = px([cx, yTop - h * 0.28])
    const [, ye] = px([cx, yTop + 0.02])
    // OR body
    g.moveTo(x0, y0)
    g.quadraticCurveTo(xm, yc, x1, y0)
    g.quadraticCurveTo(x1, (y0 + yb) / 2, xm, yb)
    g.quadraticCurveTo(x0, (y0 + yb) / 2, x0, y0)
    g.closePath()
    // the extra XOR arc
    g.moveTo(x0, ye)
    g.quadraticCurveTo(xm, yc - (y0 - ye), x1, ye)
    // output stub
    const [, ys] = px([cx, yTop - h - 0.0])
    g.moveTo(xm, yb)
    g.lineTo(xm, ys)
  }
}

/**
 * Draws the line art (base) and the arrival-time map (R = time x coverage, G = coverage). The
 * sheet's grid is drawn by the shader, so it can come in before the lines.
 */
export function drawSchematic(lite: boolean) {
  const W = lite ? 1536 : 2048
  const H = Math.round((W * SH) / SW)
  const s = W / SW
  const px = (p: Pt): Pt => [(p[0] + SW / 2) * s, (SH / 2 - p[1]) * s]
  const L = layout()

  const base = document.createElement('canvas')
  base.width = W
  base.height = H
  const g = base.getContext('2d')!
  const arr = document.createElement('canvas')
  arr.width = W
  arr.height = H
  const a = arr.getContext('2d')!
  a.fillStyle = '#000'
  a.fillRect(0, 0, W, H)

  const lw = Math.max(1.5, s * 0.0055)
  g.lineCap = a.lineCap = 'square'
  g.lineJoin = a.lineJoin = 'miter'
  const timeColor = (t: number) => `rgb(${Math.round((t / L.tMax) * 255)},255,0)`

  // signal wires
  g.strokeStyle = 'rgba(140,170,230,0.62)'
  g.lineWidth = lw
  a.lineWidth = lw * 1.6
  for (const sg of L.segs) {
    const A = px(sg.a)
    const B = px(sg.b)
    g.beginPath()
    g.moveTo(...A)
    g.lineTo(...B)
    g.stroke()
    const grad = a.createLinearGradient(A[0], A[1], B[0] + 0.01, B[1] + 0.01)
    grad.addColorStop(0, timeColor(sg.ta))
    grad.addColorStop(1, timeColor(sg.tb))
    a.strokeStyle = grad
    a.beginPath()
    a.moveTo(...A)
    a.lineTo(...B)
    a.stroke()
  }
  // junctions
  for (const d of L.dots) {
    const [X, Y] = px(d)
    g.fillStyle = 'rgba(140,170,230,0.9)'
    g.beginPath()
    g.arc(X, Y, lw * 2.2, 0, Math.PI * 2)
    g.fill()
    a.fillStyle = timeColor(d[0] + 1.06)
    a.beginPath()
    a.arc(X, Y, lw * 2.6, 0, Math.PI * 2)
    a.fill()
  }

  // gates and adders
  for (const sh of L.shapes) {
    g.beginPath()
    sh.path(g, px, s)
    g.fillStyle = '#1B1A20'
    g.fill()
    g.strokeStyle = 'rgba(140,170,230,0.9)'
    g.lineWidth = lw
    g.stroke()
    const [, ya] = px([0, sh.y0])
    const [, yb] = px([0, sh.y1])
    const grad = a.createLinearGradient(0, ya, 0, yb)
    grad.addColorStop(0, timeColor(sh.t0))
    grad.addColorStop(1, timeColor(sh.t1))
    a.beginPath()
    sh.path(a, px, s)
    a.fillStyle = grad
    a.fill()
    a.strokeStyle = grad
    a.lineWidth = lw * 1.6
    a.stroke()
  }

  // the weight: eight bars, 1010 0101, each wired straight down into a gate input
  g.strokeStyle = 'rgba(240,244,250,0.95)'
  g.lineWidth = lw
  for (const [p0, p1] of L.weightWires) {
    g.beginPath()
    g.moveTo(...px(p0))
    g.lineTo(...px(p1))
    g.stroke()
  }
  g.fillStyle = '#F4F4F6'
  BAR_X.forEach((x, i) => {
    const h = RAIL_BITS[i] ? 0.26 : 0.09
    const [x0, y0] = px([x - 0.0275, BAR_BOTTOM + h])
    const [x1, y1] = px([x + 0.0275, BAR_BOTTOM])
    g.fillRect(x0, y0, x1 - x0, y1 - y0)
    // the bar's foot meets the wire on its left side
    const [wx] = px([x - 0.025, 0])
    g.fillRect(wx - lw / 2, y1 - lw, x1 - wx + lw / 2, lw)
  })

  // the input and output terminals
  for (const [p, t] of [
    [[-1.06, BUS_Y] as Pt, 0],
    [[1.06, -0.64] as Pt, L.tMax],
  ] as const) {
    const [X, Y] = px(p)
    g.strokeStyle = 'rgba(140,170,230,0.9)'
    g.lineWidth = lw
    g.strokeRect(X - lw * 4, Y - lw * 4, lw * 8, lw * 8)
    a.fillStyle = timeColor(t)
    a.fillRect(X - lw * 5, Y - lw * 5, lw * 10, lw * 10)
  }

  const baseTex = new CanvasTexture(base)
  baseTex.colorSpace = SRGBColorSpace
  baseTex.anisotropy = 8
  baseTex.minFilter = LinearMipmapLinearFilter
  const arrTex = new CanvasTexture(arr)
  arrTex.colorSpace = NoColorSpace
  arrTex.minFilter = LinearFilter
  arrTex.generateMipmaps = false
  return { baseTex, arrTex, L }
}

/** The side-by-side panel: memory and processor with data shuttling between them. */
export function drawPanel(lite: boolean) {
  const W = lite ? 1024 : 2048
  const H = Math.round((W * SH) / SW)
  const s = W / SW
  const px = (p: Pt): Pt => [(p[0] + SW / 2) * s, (SH / 2 - p[1]) * s]
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  const lw = Math.max(1.5, s * 0.0055)
  g.lineWidth = lw
  // memory: banks of rows
  g.strokeStyle = 'rgba(140,170,230,0.8)'
  const [m0x, m0y] = px([-0.98, 0.36])
  const [m1x, m1y] = px([-0.5, -0.36])
  g.fillStyle = '#1B1A20'
  g.fillRect(m0x, m0y, m1x - m0x, m1y - m0y)
  g.strokeRect(m0x, m0y, m1x - m0x, m1y - m0y)
  g.strokeStyle = 'rgba(140,170,230,0.35)'
  for (let k = 1; k < 10; k++) {
    const [, y] = px([0, 0.36 - (k * 0.72) / 10])
    g.beginPath()
    g.moveTo(m0x + lw * 4, y)
    g.lineTo(m1x - lw * 4, y)
    g.stroke()
  }
  // processor: a grid of compute
  const [c0x, c0y] = px([0.5, 0.26])
  const [c1x, c1y] = px([0.98, -0.26])
  g.fillStyle = '#1B1A20'
  g.fillRect(c0x, c0y, c1x - c0x, c1y - c0y)
  g.strokeStyle = 'rgba(140,170,230,0.8)'
  g.strokeRect(c0x, c0y, c1x - c0x, c1y - c0y)
  g.strokeStyle = 'rgba(140,170,230,0.3)'
  for (let k = 1; k < 6; k++) {
    const x = c0x + ((c1x - c0x) * k) / 6
    const y = c0y + ((c1y - c0y) * k) / 6
    g.beginPath()
    g.moveTo(x, c0y)
    g.lineTo(x, c1y)
    g.moveTo(c0x, y)
    g.lineTo(c1x, y)
    g.stroke()
  }
  // the bus between them
  g.strokeStyle = 'rgba(140,170,230,0.5)'
  for (let k = 0; k < 7; k++) {
    const y = -0.18 + k * 0.06
    g.beginPath()
    g.moveTo(...px([-0.5, y]))
    g.lineTo(...px([0.5, y]))
    g.stroke()
  }
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 8
  tex.minFilter = LinearMipmapLinearFilter
  return tex
}

