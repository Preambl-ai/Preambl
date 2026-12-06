import { BOARD, MEM, MEM_SIZE } from './dims'
import { rng } from './math'

/**
 * The compute board's layout, in board coordinates (metres: x across, z down the robot, the
 * processor at the origin). One list of copper, pads and silkscreen paints the board's colour,
 * roughness and height maps at any resolution, and the same layout places the parts on top,
 * so every part sits on its own pads. A generic board: nothing here depicts a real product.
 */

export type Pt = [number, number]
export type Kind = 'pour' | 'clear' | 'trace' | 'bus' | 'via' | 'pad' | 'silk' | 'hole'
export type Prim =
  | { t: 'rect'; k: Kind; x: number; z: number; w: number; d: number; r: number }
  | { t: 'frame'; k: Kind; x: number; z: number; w: number; d: number; lw: number }
  | { t: 'line'; k: Kind; pts: Pt[]; w: number }
  | { t: 'circle'; k: Kind; x: number; z: number; r: number }
  | { t: 'ring'; k: Kind; x: number; z: number; r: number; lw: number }
  | { t: 'text'; k: Kind; s: string; x: number; z: number; size: number; align: CanvasTextAlign; bold: boolean }

export interface Part {
  x: number
  z: number
  w: number
  d: number
  h: number
}
export interface Passive {
  x: number
  z: number
  /** long and short side, height */
  l: number
  s: number
  h: number
  vert: boolean
  res: boolean
}
export interface Region {
  x0: number
  z0: number
  x1: number
  z1: number
}

export interface BoardLayout {
  prims: Prim[]
  passives: Passive[]
  ics: Part[]
  inductors: Part[]
  cans: Part[]
  connectors: Part[]
  mounts: Pt[]
  /** the cooler's spring posts */
  posts: Pt[]
  led: Pt
  /** the memory bus traces, each from a memory package to the processor */
  lanes: Pt[][]
  region: Region
}

const SIZES = {
  '0201': [0.0006, 0.0003, 0.00023],
  '0402': [0.001, 0.0005, 0.00035],
  '0603': [0.0016, 0.0008, 0.00045],
  '0805': [0.002, 0.00125, 0.0006],
} as const
type Size = keyof typeof SIZES

/** Offsets a polyline sideways, keeping the spacing through its bends. */
export function offsetPath(pts: Pt[], off: number): Pt[] {
  const nrm = (a: Pt, b: Pt): Pt => {
    const dx = b[0] - a[0]
    const dz = b[1] - a[1]
    const l = Math.hypot(dx, dz) || 1
    return [-dz / l, dx / l]
  }
  return pts.map((p, i) => {
    const n1 = i > 0 ? nrm(pts[i - 1], p) : nrm(p, pts[i + 1])
    const n2 = i < pts.length - 1 ? nrm(p, pts[i + 1]) : n1
    let mx = n1[0] + n2[0]
    let mz = n1[1] + n2[1]
    const ml = Math.hypot(mx, mz) || 1
    mx /= ml
    mz /= ml
    const k = off / (mx * n1[0] + mz * n1[1])
    return [p[0] + mx * k, p[1] + mz * k]
  })
}

/** The capacitors on the processor package, in rows between the lid and the substrate's edge. */
export function substrateCaps(): Passive[] {
  const out: Passive[] = []
  const [l, s, h] = SIZES['0402']
  const e = 0.0202
  for (let side = 0; side < 4; side++)
    for (let i = 0; i < 9; i++) {
      const t = (i - 4) * 0.0034
      const [x, z] = side === 0 ? [t, e] : side === 1 ? [t, -e] : side === 2 ? [e, t] : [-e, t]
      out.push({ x, z, l, s, h, vert: side >= 2, res: false })
    }
  return out
}

export function boardLayout(): BoardLayout {
  const X = BOARD.w / 2
  const Z0 = BOARD.z - BOARD.d / 2
  const Z1 = BOARD.z + BOARD.d / 2
  const pour: Prim[] = []
  const clear: Prim[] = []
  const copper: Prim[] = []
  const pads: Prim[] = []
  const silk: Prim[] = []
  const holes: Prim[] = []
  const passives: Passive[] = []
  const ics: Part[] = []
  const inductors: Part[] = []
  const cans: Part[] = []
  const connectors: Part[] = []
  const mounts: Pt[] = []
  const posts: Pt[] = []
  const lanes: Pt[][] = []
  const segs: [number, number, number, number, number][] = [] // trace segments, for keeping vias off them
  const CL = 0.00024 // copper clearance

  /* ---- primitives ---- */
  const trace = (pts: Pt[], w = 0.00012, k: Kind = 'trace') => {
    clear.push({ t: 'line', k: 'clear', pts, w: w + 2 * CL })
    copper.push({ t: 'line', k, pts, w })
    for (let i = 1; i < pts.length; i++) segs.push([pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], w / 2 + CL])
  }
  const via = (x: number, z: number, r = 0.0003) => {
    clear.push({ t: 'circle', k: 'clear', x, z, r: r + CL })
    copper.push({ t: 'circle', k: 'via', x, z, r })
    holes.push({ t: 'circle', k: 'hole', x, z, r: r * 0.42 })
  }
  const pad = (x: number, z: number, w: number, d: number, r = 0) => {
    clear.push({ t: 'rect', k: 'clear', x, z, w: w + 2 * CL, d: d + 2 * CL, r: r ? r + CL : 0 })
    pads.push({ t: 'rect', k: 'pad', x, z, w, d, r })
  }
  const roundPad = (x: number, z: number, r: number, hole = 0) => {
    clear.push({ t: 'circle', k: 'clear', x, z, r: r + CL })
    pads.push({ t: 'circle', k: 'pad', x, z, r })
    if (hole) holes.push({ t: 'circle', k: 'hole', x, z, r: hole })
  }
  const silkLine = (pts: Pt[], w = 0.00013) => silk.push({ t: 'line', k: 'silk', pts, w })
  const silkFrame = (x: number, z: number, w: number, d: number, lw = 0.00013) => silk.push({ t: 'frame', k: 'silk', x, z, w, d, lw })
  const silkRing = (x: number, z: number, r: number, lw = 0.00013) => silk.push({ t: 'ring', k: 'silk', x, z, r, lw })
  const label = (s: string, x: number, z: number, size = 0.0011, align: CanvasTextAlign = 'left', bold = false) =>
    silk.push({ t: 'text', k: 'silk', s, x, z, size, align, bold })
  const corners = (x: number, z: number, w: number, d: number, len = 0.0016) => {
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const cx = x + (sx * w) / 2
        const cz = z + (sz * d) / 2
        silkLine([
          [cx - sx * len, cz],
          [cx, cz],
          [cx, cz - sz * len],
        ])
      }
  }
  const pin1 = (x: number, z: number) => silk.push({ t: 'circle', k: 'silk', x, z, r: 0.0003 })

  /* ---- parts ---- */
  const passive = (x: number, z: number, size: Size, vert = false, res = false, fan = 0) => {
    const [l, s, h] = SIZES[size]
    passives.push({ x, z, l, s, h, vert, res })
    const off = l * 0.37
    const pl = l * 0.34
    const pw = s * 1.15
    for (const k of [-1, 1]) {
      if (vert) pad(x, z + k * off, pw, pl)
      else pad(x + k * off, z, pl, pw)
    }
    if (fan) {
      // a via just past one end, the usual fan-out for a decoupling capacitor
      const ex = vert ? x : x + fan * off
      const ez = vert ? z + fan * off : z
      const vx = vert ? ex : ex + fan * 0.0009
      const vz = vert ? ez + fan * 0.0009 : ez
      trace([[ex, ez], [vx, vz]], 0.00016)
      via(vx, vz, 0.00022)
    }
  }
  const row = (x0: number, z0: number, n: number, dx: number, dz: number, size: Size, vert = false, resEvery = 0, fan = 0) => {
    for (let i = 0; i < n; i++)
      passive(x0 + i * dx, z0 + i * dz, size, vert, resEvery > 0 && i % resEvery === resEvery - 1, fan ? (i % 2 ? fan : -fan) : 0)
  }
  /** A moulded package. With pins, QFN pads show just past each edge. */
  const ic = (x: number, z: number, w: number, d: number, h: number, name = '', pins = false, nameBelow = false) => {
    ics.push({ x, z, w, d, h })
    if (pins) {
      const pitch = 0.0005
      for (const along of ['x', 'z'] as const) {
        const len = along === 'x' ? w : d
        const n = Math.max(2, Math.floor((len - 0.0012) / pitch))
        for (let i = 0; i < n; i++) {
          const t = (i - (n - 1) / 2) * pitch
          for (const sg of [-1, 1]) {
            if (along === 'x') pad(x + t, z + sg * (d / 2 + 0.00012), 0.00026, 0.00068)
            else pad(x + sg * (w / 2 + 0.00012), z + t, 0.00068, 0.00026)
          }
        }
      }
    }
    corners(x, z, w + 0.0016, d + 0.0016, Math.max(0.0008, Math.min(w, d) * 0.22))
    pin1(x - w / 2 - 0.0012, z - d / 2 - 0.0012)
    if (name) label(name, x - w / 2, nameBelow ? z + d / 2 + 0.0019 : z - d / 2 - 0.0019)
  }
  const inductor = (x: number, z: number, name: string) => {
    const s = 0.0078
    inductors.push({ x, z, w: s, d: s, h: 0.0036 })
    for (const k of [-1, 1]) pad(x + k * (s / 2 - 0.0012), z, 0.0028, s * 0.72)
    silkFrame(x, z, s + 0.0014, s + 0.0014)
    label(name, x - s / 2 - 0.0007, z - s / 2 - 0.0018)
  }
  const connector = (x: number, z: number, w: number, d: number, h: number, axis: 'x' | 'z', name: string, pitch = 0.0005) => {
    connectors.push({ x, z, w, d, h })
    const len = axis === 'x' ? w : d
    const wid = axis === 'x' ? d : w
    const n = Math.floor((len - 0.002) / pitch) + 1
    const pw = Math.min(pitch * 0.5, 0.0012)
    for (let i = 0; i < n; i++) {
      const t = (i - (n - 1) / 2) * pitch
      for (const sg of [-1, 1]) {
        if (axis === 'x') pad(x + t, z + sg * (wid / 2 + 0.0003), pw, 0.0009)
        else pad(x + sg * (wid / 2 + 0.0003), z + t, 0.0009, pw)
      }
    }
    for (const sg of [-1, 1]) {
      if (axis === 'x') pad(x + sg * (len / 2 + 0.0008), z, 0.0012, wid * 0.8)
      else pad(x, z + sg * (len / 2 + 0.0008), wid * 0.8, 0.0012)
    }
    corners(x, z, w + 0.0034, d + 0.0034, 0.0018)
    if (axis === 'x') label(name, x - w / 2 - 0.0017, z - d / 2 - 0.0034)
    else label(name, x, z - d / 2 - 0.0036, 0.0011, 'center')
  }
  const mount = (x: number, z: number) => {
    mounts.push([x, z])
    clear.push({ t: 'circle', k: 'clear', x, z, r: 0.0047 })
    pads.push({ t: 'circle', k: 'pad', x, z, r: 0.0034 })
    holes.push({ t: 'circle', k: 'hole', x, z, r: 0.0016 })
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8
      via(x + Math.cos(a) * 0.0041, z + Math.sin(a) * 0.0041, 0.00021)
    }
    silkRing(x, z, 0.0054, 0.00015)
  }
  const post = (x: number, z: number) => {
    posts.push([x, z])
    roundPad(x, z, 0.0027, 0.0011)
    silkRing(x, z, 0.0034)
  }
  const testPoint = (x: number, z: number, name: string) => {
    roundPad(x, z, 0.00055)
    silkRing(x, z, 0.00095, 0.00012)
    label(name, x + 0.0014, z, 0.0009)
  }
  const fiducial = (x: number, z: number) => {
    clear.push({ t: 'circle', k: 'clear', x, z, r: 0.0015 })
    pads.push({ t: 'circle', k: 'pad', x, z, r: 0.0005 })
  }

  /* ---- the board ---- */
  // copper pour over everything, held back from the edge
  pour.push({ t: 'rect', k: 'pour', x: 0, z: BOARD.z, w: BOARD.w - 0.0026, d: BOARD.d - 0.0026, r: 0.002 })
  for (const [x, z] of [
    [-0.087, Z0 + 0.008],
    [0.087, Z0 + 0.008],
    [-0.087, Z1 - 0.008],
    [0.087, Z1 - 0.008],
  ] as Pt[])
    mount(x, z)

  // the processor (U1): its balls are under the package; corner marks and its decoupling
  corners(0, 0, 0.0488, 0.0488, 0.004)
  label('U1', -0.0244, -0.0262, 0.0013)
  pin1(-0.0262, -0.0232)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) post(sx * 0.029, sz * 0.029)
  row(-0.0115, -0.0262, 17, 0.0018, 0, '0402', true, 0, 1)
  row(-0.0105, -0.0296, 12, 0.0022, 0, '0201')
  row(-0.0175, 0.0262, 8, 0.0018, 0, '0402', true, 0, 1)
  for (const sd of [-1, 1]) {
    row(sd * 0.0256, -0.0172, 5, sd * 0.0021, 0, '0201')
    row(sd * 0.0256, -0.0204, 5, sd * 0.0021, 0, '0402', false, 3)
  }

  // memory: four packages, each with a bus of traces into the processor
  MEM.forEach((m, i) => {
    const sd = Math.sign(m.x)
    const sz = Math.sign(m.z)
    const inner = Math.abs(m.x) - MEM_SIZE.w / 2
    corners(m.x, m.z, MEM_SIZE.w + 0.0016, MEM_SIZE.d + 0.0016, 0.0022)
    pin1(m.x - MEM_SIZE.w / 2 - 0.0012, m.z - MEM_SIZE.d / 2 - 0.0012)
    label(`U${2 + i}`, m.x + sd * (MEM_SIZE.w / 2 + 0.0011), m.z + sz * 0.0046, 0.0011, sd > 0 ? 'left' : 'right')
    const xin = sd * (inner + 0.0006)
    const xj = sd * (inner - 0.0035)
    const xe = sd * 0.0212
    const n = 11
    for (let l = 0; l < n; l++) {
      const off = l - (n - 1) / 2
      const z0 = m.z + off * 0.00072
      const z1 = m.z * 0.8 + off * 0.00052
      const pts: Pt[] = [
        [xin, z0],
        [xj, z0],
        [xj - sd * Math.abs(z1 - z0), z1],
        [xe, z1],
      ]
      trace(pts, 0.0001, 'bus')
      lanes.push(pts)
    }
    // a clock pair with a length-matching meander, on the bus's outer side
    const zc0 = m.z + sz * 0.0049
    const zc1 = m.z * 0.8 + sz * 0.0038
    const xa = sd * 0.031
    const q = 0.0008
    const amp = sz * 0.0011
    const path: Pt[] = [
      [xin, zc0],
      [xj, zc0],
      [xj - sd * Math.abs(zc1 - zc0), zc1],
    ]
    for (let j = 0; j < 7; j += 2) {
      const x0 = xa - sd * j * q
      const x1 = xa - sd * (j + 1) * q
      path.push([x0, zc1], [x0, zc1 + amp], [x1, zc1 + amp], [x1, zc1])
    }
    path.push([xe, zc1])
    for (const o of [-0.00016, 0.00016]) trace(offsetPath(path, o), 0.0001)
  })
  for (const sd of [-1, 1]) {
    // decoupling down the outer side of each memory pair, and between the packages
    row(sd * 0.0575, -0.0156, 25, 0, 0.0013, '0402', false, 0, sd)
    row(sd * 0.0607, -0.012, 12, 0, 0.002, '0201', false, 4)
    row(sd * 0.0415, 0, 6, sd * 0.0019, 0, '0201')
    // a small regulator for the memory, and the side connector out to the arm
    ic(sd * 0.0705, -0.008, 0.004, 0.004, 0.0008, sd > 0 ? 'U9' : 'U13', true)
    row(sd * 0.0665, -0.0012, 4, sd * 0.0021, 0, '0402', true)
    connector(sd * 0.084, 0.01, 0.0045, 0.022, 0.0028, 'z', sd > 0 ? 'J3' : 'J2')
    // four differential pairs from the processor out to the side connector
    const c: Pt[] = [
      [sd * 0.0205, 0.0195],
      [sd * 0.064, 0.0195],
      [sd * 0.074, 0.0095],
      [sd * 0.0812, 0.0095],
    ]
    for (let k = 0; k < 4; k++) for (const o of [-0.00014, 0.00014]) trace(offsetPath(c, sd * ((k - 1.5) * 0.0011 + o)), 0.0001)
  }

  // power: a four-phase regulator for the processor, top left
  ;[-0.083, -0.072, -0.061, -0.05].forEach((x, i) => {
    inductor(x, -0.05, `L${i + 1}`)
    for (const k of [-1, 1]) ic(x + k * 0.0019, -0.0412, 0.0033, 0.0033, 0.0009, '', true)
  })
  row(-0.0875, -0.0345, 18, 0.0023, 0, '0805', true)
  ic(-0.08, -0.0805, 0.0073, 0.0043, 0.0019, 'C1')
  ic(-0.08, -0.0705, 0.0073, 0.0043, 0.0019, 'C2')
  ic(-0.066, -0.07, 0.006, 0.006, 0.0009, 'U10', true)
  row(-0.0705, -0.0757, 5, 0.0022, 0, '0402')
  row(-0.0705, -0.0644, 5, 0.0022, 0, '0402', false, 2)
  row(-0.0605, -0.0735, 5, 0, 0.0018, '0402', true)
  // the supply from the battery connector up the left edge, into the regulator through a via field
  trace(
    [
      [-0.031, 0.0622],
      [-0.031, 0.0575],
      [-0.0855, 0.0575],
      [-0.0915, 0.0515],
      [-0.0915, -0.03],
    ],
    0.0016,
  )
  for (let i = 0; i < 4; i++) for (const dx of [-0.0006, 0.0006]) via(-0.0915 + dx, -0.0305 - i * 0.0011, 0.00024)

  // a second regulator for the memory, top right
  inductor(0.058, -0.034, 'L5')
  inductor(0.069, -0.034, 'L6')
  for (const x of [0.058, 0.069]) for (const k of [-1, 1]) ic(x + k * 0.0019, -0.0255, 0.0033, 0.0033, 0.0009, '', true)
  row(0.0515, -0.0415, 12, 0.0022, 0, '0603', true)
  ic(0.0825, -0.032, 0.003, 0.003, 0.0008, 'U11', true)
  connector(0.0838, -0.046, 0.0055, 0.003, 0.0025, 'x', 'J5', 0.00125)

  // a camera link: four pairs from the processor up to the head's flex connector
  connector(-0.047, -0.0875, 0.02, 0.0035, 0.002, 'x', 'J4')
  {
    const c: Pt[] = [
      [-0.017, -0.021],
      [-0.017, -0.031],
      [-0.047, -0.061],
      [-0.047, -0.0853],
    ]
    for (let k = 0; k < 4; k++) for (const o of [-0.00014, 0.00014]) trace(offsetPath(c, (k - 1.5) * 0.0011 + o), 0.0001)
  }

  // under the cooler: a crystal, a clock buffer, and a bus across to the memory regulator
  cans.push({ x: -0.012, z: -0.038, w: 0.0032, d: 0.0025, h: 0.0008 })
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) pad(-0.012 + sx * 0.0011, -0.038 + sz * 0.0008, 0.0009, 0.0007)
  label('Y1', -0.0136, -0.0412)
  ic(0.012, -0.038, 0.003, 0.003, 0.0008, 'U12', true)
  row(0.0075, -0.034, 4, 0, -0.0016, '0201', true)
  {
    const c: Pt[] = [
      [-0.026, -0.0455],
      [0.046, -0.0455],
    ]
    for (let k = 0; k < 6; k++) {
      const p = offsetPath(c, (k - 2.5) * 0.0006)
      trace(p, 0.0001)
      via(p[0][0] - (k % 2) * 0.0007, p[0][1], 0.00022)
      via(p[1][0] + (k % 2) * 0.0007, p[1][1], 0.00022)
    }
  }
  // the cooler's footprint: fin stack and fan
  silkFrame(0.002, -0.072, 0.0452, 0.0285)
  silkFrame(0.0505, -0.068, 0.0532, 0.0432)
  label('FAN1', 0.0255, -0.0915)
  for (const [x, z] of [
    [0.0268, -0.0478],
    [0.0742, -0.0478],
    [0.0742, -0.0882],
  ] as Pt[])
    roundPad(x, z, 0.0012, 0.0006)

  // bottom: storage, an interface chip, the battery connector, a microcontroller, the radio
  ic(-0.06, 0.045, 0.0115, 0.013, 0.0012, 'U6')
  row(-0.0518, 0.0395, 6, 0, 0.0021, '0402')
  ic(-0.032, 0.049, 0.005, 0.005, 0.0009, 'U7', true, true)
  row(-0.0355, 0.0435, 4, 0.0022, 0, '0201')
  {
    const c: Pt[] = [
      [-0.0205, 0.021],
      [-0.0205, 0.031],
      [-0.0285, 0.039],
      [-0.0478, 0.039],
    ]
    for (let k = 0; k < 4; k++) {
      const p = offsetPath(c, (k - 1.5) * 0.0007)
      trace(p, 0.0001)
      const e = p[p.length - 1]
      via(e[0] - (k % 2) * 0.0008, e[1], 0.00022)
    }
  }
  connector(-0.035, 0.066, 0.016, 0.0055, 0.006, 'x', 'J1', 0.0025)
  ic(0, 0.046, 0.007, 0.007, 0.0009, 'U8', true)
  for (let k = 0; k < 6; k++)
    trace(
      [
        [(k - 2.5) * 0.0006, 0.021],
        [(k - 2.5) * 0.0006, 0.0423],
      ],
      0.0001,
    )
  row(0.0062, 0.0435, 4, 0, 0.0018, '0402')
  row(-0.003, 0.0517, 4, 0.0022, 0, '0201')
  // the radio under its shield can, and the antenna socket
  {
    const sx = 0.06
    const sz = 0.047
    for (const sg of [-1, 1]) {
      pad(sx, sz + sg * 0.0111, 0.0302, 0.0007)
      pad(sx + sg * 0.0151, sz, 0.0007, 0.0222)
    }
    const c: Pt[] = [
      [0.0125, 0.021],
      [0.0125, 0.031],
      [0.0195, 0.038],
      [0.045, 0.038],
    ]
    for (let k = 0; k < 4; k++) trace(offsetPath(c, (k - 1.5) * 0.0007), 0.0001)
    row(0.048, 0.0335, 11, 0.0022, 0, '0201')
    cans.push({ x: 0.081, z: 0.04, w: 0.003, d: 0.003, h: 0.0012 })
    pad(0.081, 0.0383, 0.001, 0.0008)
    for (const sg of [-1, 1]) pad(0.081 + sg * 0.0013, 0.0408, 0.0007, 0.0021)
    label('ANT', 0.081, 0.0438, 0.0009, 'center')
  }
  // a status light, test points, fiducials, and the board's name
  const led: Pt = [-0.017, 0.068]
  for (const k of [-1, 1]) pad(led[0] + k * 0.0006, led[1], 0.0006, 0.0009)
  label('STAT', led[0], led[1] - 0.0016, 0.0009, 'center')
  testPoint(-0.0075, 0.0695, 'TP1')
  testPoint(0.0005, 0.0695, 'TP2')
  fiducial(-0.05, 0.0695)
  fiducial(0.0905, 0.026)
  fiducial(-0.03, -0.0925)
  label('PREAMBL', 0.0125, 0.0612, 0.0026, 'left', true)
  label('COMPUTE MODULE', 0.0125, 0.0647, 0.00105)
  label('REV A', 0.0125, 0.0675, 0.00105)

  /* ---- stitching: vias along the edges and through the free copper, kept off everything ---- */
  const r = rng(21)
  const boxes: [number, number, number, number][] = []
  const addBox = (x: number, z: number, w: number, d: number, m: number) => boxes.push([x - w / 2 - m, z - d / 2 - m, x + w / 2 + m, z + d / 2 + m])
  for (const p of passives) addBox(p.x, p.z, p.vert ? p.s : p.l, p.vert ? p.l : p.s, 0.0014)
  for (const p of [...ics, ...inductors, ...cans, ...connectors]) addBox(p.x, p.z, p.w, p.d, 0.0018)
  for (const [x, z] of [...mounts, ...posts]) addBox(x, z, 0.011, 0.011, 0.0004)
  addBox(0, 0, 0.049, 0.049, 0) // the processor
  for (const m of MEM) addBox(m.x, m.z, MEM_SIZE.w, MEM_SIZE.d, 0.0016)
  addBox(0.06, 0.047, 0.031, 0.023, 0.001) // shield can
  addBox(0.024, 0.0645, 0.026, 0.0105, 0) // the board's name
  addBox(led[0], led[1], 0.004, 0.005, 0)
  const segDist = (x: number, z: number, s: [number, number, number, number, number]) => {
    const [ax, az, bx, bz] = s
    const dx = bx - ax
    const dz = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
    return Math.hypot(x - ax - t * dx, z - az - t * dz) - s[4]
  }
  const free = (x: number, z: number, m: number) => {
    if (Math.abs(x) > X - 0.0025 || z < Z0 + 0.0025 || z > Z1 - 0.0025) return false
    for (const b of boxes) if (x > b[0] - m && x < b[2] + m && z > b[1] - m && z < b[3] + m) return false
    for (const s of segs) if (segDist(x, z, s) < m) return false
    return true
  }
  const placed: Pt[] = []
  const stitch = (x: number, z: number) => {
    if (!free(x, z, 0.0007)) return
    for (const [px, pz] of placed) if (Math.hypot(px - x, pz - z) < 0.0018) return
    placed.push([x, z])
    via(x, z, 0.00024)
  }
  for (let x = -X + 0.004; x < X - 0.003; x += 0.003) {
    stitch(x, Z0 + 0.0034)
    stitch(x, Z1 - 0.0034)
  }
  for (let z = Z0 + 0.008; z < Z1 - 0.006; z += 0.003) stitch(X - 0.0034, z)
  for (let i = 0; i < 2600 && placed.length < 340; i++) stitch((r() - 0.5) * BOARD.w, Z0 + r() * BOARD.d)
  // short escapes: a via, a 45° jog, another via
  for (let i = 0, n = 0; i < 1600 && n < 70; i++) {
    const x = (r() - 0.5) * BOARD.w
    const z = Z0 + r() * BOARD.d
    const a = (Math.floor(r() * 8) * Math.PI) / 4
    const len = 0.002 + r() * 0.004
    const ex = x + Math.cos(a) * len
    const ez = z + Math.sin(a) * len
    if (!free(x, z, 0.0012) || !free(ex, ez, 0.0012) || !free((x + ex) / 2, (z + ez) / 2, 0.0012)) continue
    trace(
      [
        [x, z],
        [ex, ez],
      ],
      0.00012,
    )
    via(x, z, 0.00024)
    via(ex, ez, 0.00024)
    n++
  }

  return {
    prims: [...pour, ...clear, ...copper, ...pads, ...silk, ...holes],
    passives,
    ics,
    inductors,
    cans,
    connectors,
    mounts,
    posts,
    led,
    lanes,
    region: { x0: -X, z0: Z0, x1: X, z1: Z1 },
  }
}

/* ------------------------------------------------------------ painting */

type Mode = 'color' | 'orm' | 'glow'
/** Colour; and roughness/metal/height packed as R = height, G = roughness, B = metalness. */
const STYLE: Record<Mode, Partial<Record<Kind, string>>> = {
  color: {
    pour: '#0C1C38',
    clear: '#08132A',
    trace: '#14294D',
    bus: '#1B3866',
    via: '#183257',
    pad: '#A9B5CA',
    silk: '#C9D3E3',
    hole: '#02040A',
  },
  orm: {
    pour: 'rgb(92,112,0)',
    clear: 'rgb(56,126,0)',
    trace: 'rgb(138,96,0)',
    bus: 'rgb(138,96,0)',
    via: 'rgb(150,92,0)',
    pad: 'rgb(150,70,255)',
    silk: 'rgb(178,206,0)',
    hole: 'rgb(0,220,0)',
  },
  glow: { bus: '#ffffff' },
}

/** Paints a region of the board into a canvas W pixels wide. */
export function paintBoard(g: CanvasRenderingContext2D, L: BoardLayout, mode: Mode, R: Region, W: number, H: number) {
  const s = W / (R.x1 - R.x0)
  const st = STYLE[mode]
  g.setTransform(1, 0, 0, 1, 0, 0)
  g.fillStyle = mode === 'glow' ? '#000000' : st.clear!
  g.fillRect(0, 0, W, H)
  g.setTransform(s, 0, 0, s, -R.x0 * s, -R.z0 * s)
  g.lineCap = 'round'
  g.lineJoin = 'round'
  const minW = 0.85 / s
  const m = 0.004
  const outside = (x0: number, z0: number, x1: number, z1: number) => x1 < R.x0 - m || x0 > R.x1 + m || z1 < R.z0 - m || z0 > R.z1 + m
  for (const p of L.prims) {
    const fill = st[p.k]
    if (!fill) continue
    switch (p.t) {
      case 'rect': {
        if (outside(p.x - p.w / 2, p.z - p.d / 2, p.x + p.w / 2, p.z + p.d / 2)) continue
        g.fillStyle = fill
        g.beginPath()
        if (p.r) g.roundRect(p.x - p.w / 2, p.z - p.d / 2, p.w, p.d, p.r)
        else g.rect(p.x - p.w / 2, p.z - p.d / 2, p.w, p.d)
        g.fill()
        break
      }
      case 'frame':
        if (outside(p.x - p.w / 2, p.z - p.d / 2, p.x + p.w / 2, p.z + p.d / 2)) continue
        g.strokeStyle = fill
        g.lineWidth = Math.max(p.lw, minW)
        g.strokeRect(p.x - p.w / 2, p.z - p.d / 2, p.w, p.d)
        break
      case 'line': {
        let x0 = Infinity
        let z0 = Infinity
        let x1 = -Infinity
        let z1 = -Infinity
        for (const [x, z] of p.pts) {
          x0 = Math.min(x0, x)
          x1 = Math.max(x1, x)
          z0 = Math.min(z0, z)
          z1 = Math.max(z1, z)
        }
        if (outside(x0, z0, x1, z1)) continue
        g.strokeStyle = fill
        g.lineWidth = Math.max(p.w * (mode === 'glow' ? 1.5 : 1), minW)
        g.beginPath()
        g.moveTo(p.pts[0][0], p.pts[0][1])
        for (let i = 1; i < p.pts.length; i++) g.lineTo(p.pts[i][0], p.pts[i][1])
        g.stroke()
        break
      }
      case 'circle':
        if (outside(p.x - p.r, p.z - p.r, p.x + p.r, p.z + p.r)) continue
        g.fillStyle = fill
        g.beginPath()
        g.arc(p.x, p.z, Math.max(p.r, minW / 2), 0, Math.PI * 2)
        g.fill()
        break
      case 'ring':
        if (outside(p.x - p.r, p.z - p.r, p.x + p.r, p.z + p.r)) continue
        g.strokeStyle = fill
        g.lineWidth = Math.max(p.lw, minW)
        g.beginPath()
        g.arc(p.x, p.z, p.r, 0, Math.PI * 2)
        g.stroke()
        break
      case 'text': {
        const px = p.size * s
        if (px < 5 || outside(p.x - 0.02, p.z - p.size, p.x + 0.02, p.z + p.size)) continue
        g.save()
        g.setTransform(1, 0, 0, 1, (p.x - R.x0) * s, (p.z - R.z0) * s)
        g.fillStyle = fill
        g.font = `${p.bold ? 700 : 500} ${px.toFixed(2)}px "JetBrains Mono", ui-monospace, monospace`
        g.textAlign = p.align
        g.textBaseline = 'middle'
        g.fillText(p.s, 0, 0)
        g.restore()
        break
      }
    }
  }
}
