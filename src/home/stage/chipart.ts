import { CanvasTexture, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, type Texture } from 'three'
import { DIE } from './dims'
import { rng } from './math'

/**
 * The processor die, painted at two scales from one layout, plus the cell rows and wiring at
 * the centre of the middle tile that the stage builds in 3D. Everything here is generic chip
 * anatomy (blocks, rows of standard cells, routing layers, a power grid, pads). Nothing depicts
 * how weights are implemented.
 *
 * Die coordinates are board-frame metres: x across, z down the die, the die's top centre at 0.
 */

type Ctx = CanvasRenderingContext2D
/** 0: colour; 1: packed maps (G = roughness, B = metalness) */
export type Mode = 0 | 1

/** Row pitch of the standard cells. */
export const ROW = 0.000012
/** The compute array: 7 x 7 identical tiles, the middle one centred on the die. */
export const TILE = { n: 7, pitch: 0.00206, size: 0.00196 }
/** The window, at the centre of the middle tile, where cells and wiring are built in 3D (half sizes). */
export const WINDOW = { desktop: 0.00075, mobile: 0.00034, z: ROW * 38.5 }
/** Top-metal power straps, over the whole die. */
export const STRAP = { vx: 0.000064, vw: 0.000007, hz: 0.000048, hw: 0.000005 }
export const M3_PITCH = 0.000005
/** The cell pattern texture covers this much: two cells wide, one row tall. */
export const PATTERN = { w: 0.000024, h: ROW }

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
/** How fully the 3D build shows at a point: 1 inside the window, easing to 0 at its edge. */
export function edgeFade(x: number, z: number, rx: number, rz: number) {
  const f = (u: number) => 1 - smooth(0.7, 1, u)
  return f(Math.abs(x) / rx) * f(Math.abs(z) / rz)
}

const MAT: Record<string, [string, string]> = {
  si: ['#050A16', 'rgb(0,60,30)'],
  seal: ['#7084AC', 'rgb(0,45,255)'],
  pad: ['#8A9BBF', 'rgb(0,90,255)'],
  padIn: ['#55678C', 'rgb(0,120,255)'],
  io: ['#0C1B38', 'rgb(0,105,60)'],
  ioLine: ['#2C4F8A', 'rgb(0,70,210)'],
  logic: ['#15305C', 'rgb(0,110,60)'],
  data: ['#1A3A6E', 'rgb(0,100,80)'],
  macro: ['#0A1631', 'rgb(0,85,50)'],
  macroLine: ['#2A4C80', 'rgb(0,60,220)'],
  chan: ['#081228', 'rgb(0,100,50)'],
  wire: ['#29497F', 'rgb(0,55,225)'],
  cell: ['#16305A', 'rgb(0,118,45)'],
  gap: ['#060E20', 'rgb(0,140,30)'],
  rail: ['#5A76AC', 'rgb(0,50,240)'],
  m2: ['#4A67A0', 'rgb(0,58,225)'],
  via: ['#AFC0E2', 'rgb(0,40,255)'],
  m3: ['#5A79B2', 'rgb(0,52,232)'],
  strap: ['#6E87BA', 'rgb(0,42,248)'],
  coil: ['#8196C2', 'rgb(0,38,255)'],
  mark: ['#90A7D4', 'rgb(0,60,200)'],
}
/** Cell colours, dark to light: tone follows how densely each patch of logic is placed. */
export const CELL_TONES = ['#0F2445', '#132B51', '#17325D', '#1B3A69', '#204375', '#274D83']
const ink = (g: Ctx, m: Mode, key: string, a = 1) => {
  g.globalAlpha = a
  g.fillStyle = g.strokeStyle = MAT[key][m]
}

function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!]
}

/**
 * The canvas silently drops shapes whose area is tiny in its own units, and the chip is laid out
 * in metres, where a transistor is 1e-12 square. So the painters draw in metres through this
 * wrapper, which hands the canvas micrometres: set the real transform with scale / MICRO.
 */
const MICRO = 1e6
const SCALED = new Set(['fillRect', 'strokeRect', 'rect', 'moveTo', 'lineTo', 'translate', 'quadraticCurveTo'])
function micro(g: Ctx): Ctx {
  return new Proxy(g, {
    get(t, k) {
      const v = Reflect.get(t, k)
      if (typeof v === 'function') {
        if (k === 'arc') return (x: number, y: number, r: number, a0: number, a1: number, ccw?: boolean) => t.arc(x * MICRO, y * MICRO, r * MICRO, a0, a1, ccw)
        if (SCALED.has(k as string)) return (...a: number[]) => (v as (...a: number[]) => void).apply(t, a.map((n) => n * MICRO))
        return (v as (...a: unknown[]) => unknown).bind(t)
      }
      return k === 'lineWidth' ? (v as number) / MICRO : v
    },
    set(t, k, v) {
      return Reflect.set(t, k, k === 'lineWidth' ? (v as number) * MICRO : v)
    },
  })
}
function tex(c: HTMLCanvasElement, srgb: boolean, repeat = false): Texture {
  const t = new CanvasTexture(c)
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace
  t.anisotropy = 16
  t.minFilter = LinearMipmapLinearFilter
  if (repeat) t.wrapS = t.wrapT = RepeatWrapping
  return t
}

/* ------------------------------------------------------------ one tile's layout */

export interface Blk {
  x0: number
  z0: number
  x1: number
  z1: number
  kind: 'logic' | 'data' | 'macro'
}
/** An axis-aligned piece of metal: centre, length along its axis, width across. */
export interface Seg {
  x: number
  z: number
  l: number
  w: number
  along: 'x' | 'z'
}
/** A standard cell: centre x, the top edge of its row, width, tone index. */
export interface Cell {
  x: number
  z: number
  w: number
  tone: number
  /** which of the two cell patterns its top shows */
  kind: 0 | 1
}
export interface TileLayout {
  blocks: Blk[]
  cells: Cell[]
  rails: Seg[]
  m2: Seg[]
  vias: Seg[]
  m3: Seg[]
}

const um = 0.000001
/** The central band holds the 3D window; smaller blocks sit above and below it, between routing channels. */
const CZ = ROW * 40.5
const BLOCKS: Blk[] = [
  { x0: -760 * um, z0: -CZ, x1: 760 * um, z1: CZ, kind: 'logic' },
  { x0: -940 * um, z0: -CZ, x1: -790 * um, z1: CZ, kind: 'data' },
  { x0: 790 * um, z0: -CZ, x1: 940 * um, z1: CZ, kind: 'data' },
  { x0: -940 * um, z0: -940 * um, x1: -340 * um, z1: -516 * um, kind: 'data' },
  { x0: -310 * um, z0: -940 * um, x1: 290 * um, z1: -700 * um, kind: 'macro' },
  { x0: -310 * um, z0: -670 * um, x1: 290 * um, z1: -516 * um, kind: 'logic' },
  { x0: 320 * um, z0: -940 * um, x1: 940 * um, z1: -516 * um, kind: 'logic' },
  { x0: -940 * um, z0: 516 * um, x1: -340 * um, z1: 940 * um, kind: 'logic' },
  { x0: -310 * um, z0: 516 * um, x1: 290 * um, z1: 940 * um, kind: 'data' },
  { x0: 320 * um, z0: 516 * um, x1: 940 * um, z1: 700 * um, kind: 'logic' },
  { x0: 320 * um, z0: 730 * um, x1: 940 * um, z1: 940 * um, kind: 'macro' },
]
/** Exaggerated widths, so the wiring stays a pixel or more wide when it is built in 3D. */
export const WIDTH = { rail: 1.4 * um, m2: 1.3 * um, via: 1.3 * um, m3: 1.5 * um }

/** Smooth value noise, 0..1, for placement density. */
function valueNoise(seed: number) {
  const hash = (i: number, j: number) => {
    let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 144269)) | 0
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295
  }
  return (x: number, y: number) => {
    const i = Math.floor(x)
    const j = Math.floor(y)
    const fx = x - i
    const fy = y - j
    const sx = fx * fx * (3 - 2 * fx)
    const sy = fy * fy * (3 - 2 * fy)
    const a = hash(i, j)
    const b = hash(i + 1, j)
    const c = hash(i, j + 1)
    const d = hash(i + 1, j + 1)
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
  }
}

let cached: TileLayout | null = null
/** The tile's cells and wiring. Deterministic, so the 3D window matches the painted tile exactly. */
export function tileLayout(): TileLayout {
  if (cached) return cached
  const r = rng(31)
  const cells: Cell[] = []
  const rails: Seg[] = []
  const m2: Seg[] = []
  const vias: Seg[] = []
  const m3: Seg[] = []
  const DATA = [6, 4, 9, 4, 6, 12, 3, 8, 5, 7].map((w) => w * um)
  const DATA_TONE = [2, 4, 3, 1, 3, 5, 2, 4, 1, 3]
  const n1 = valueNoise(3)
  const n2 = valueNoise(9)
  const density = (x: number, z: number) => 0.62 * n1(x / (90 * um), z / (90 * um)) + 0.38 * n2(x / (26 * um), z / (26 * um))
  for (const b of BLOCKS) {
    if (b.kind === 'macro') continue
    // rows sit on one grid for the whole tile, so the window's rows line up with the painted ones
    const k0 = Math.ceil(b.z0 / ROW + 26.5)
    const k1 = Math.floor(b.z1 / ROW + 26.5)
    for (let k = k0; k < k1; k++) {
      const zt = (k - 26.5) * ROW
      rails.push({ x: (b.x0 + b.x1) / 2, z: zt, l: b.x1 - b.x0, w: WIDTH.rail, along: 'x' })
      let x = b.x0
      let di = k % 4 === 3 ? 3 : 0
      while (x < b.x1 - 2 * um) {
        if (b.kind === 'data') {
          const k = di++ % DATA.length
          const w = Math.min(DATA[k], b.x1 - x)
          cells.push({ x: x + w / 2, z: zt, w, tone: DATA_TONE[k], kind: w > 8 * um ? 1 : 0 })
          x += w
          continue
        }
        // placement: dense patches read lighter, sparse ones leave gaps of bare silicon
        const d = density(x, zt)
        if (r() < (0.42 - d) * 0.9) {
          x += (2 + r() * 6) * um
          continue
        }
        const w = Math.min((3 + r() * 9) * um, b.x1 - x)
        const tone = Math.round(d * 6.4 - 0.9 + (r() - 0.5) * 1.8)
        cells.push({ x: x + w / 2, z: zt, w, tone: Math.min(CELL_TONES.length - 1, Math.max(0, tone)), kind: w > 8.5 * um ? 1 : 0 })
        x += w
      }
      // second metal: three horizontal tracks in each row, busier where the logic is denser
      for (const dz of [3, 6, 9]) {
        let xx = b.x0 + r() * 8 * um
        while (xx < b.x1 - 8 * um) {
          const l = Math.min((6 + r() * 40) * um, b.x1 - xx)
          if (r() < 0.25 + 0.75 * density(xx, zt)) {
            m2.push({ x: xx + l / 2, z: zt + dz * um, l, w: WIDTH.m2, along: 'x' })
            // vias up to the third metal at either end, on its track grid
            for (const end of [xx + 1 * um, xx + l - 1 * um]) {
              if (r() > 0.6) continue
              const vx = (Math.round(end / M3_PITCH - 0.5) + 0.5) * M3_PITCH
              if (vx > xx && vx < xx + l) vias.push({ x: vx, z: zt + dz * um, l: WIDTH.via, w: WIDTH.via, along: 'x' })
            }
          }
          xx += l + (4 + r() * 14) * um
        }
      }
    }
    // third metal: vertical tracks on a fixed pitch
    for (let j = Math.ceil(b.x0 / M3_PITCH - 0.5); (j + 0.5) * M3_PITCH < b.x1; j++) {
      const x = (j + 0.5) * M3_PITCH
      let z = b.z0 + r() * 30 * um
      while (z < b.z1 - 10 * um) {
        const l = Math.min((12 + r() * 70) * um, b.z1 - z)
        if (r() < 0.15 + 0.85 * density(x, z) ** 1.5) m3.push({ x, z: z + l / 2, l, w: WIDTH.m3, along: 'z' })
        z += l + (8 + r() * 34) * um
      }
    }
  }
  cached = { blocks: BLOCKS, cells, rails, m2, vias, m3 }
  return cached
}

/** Straps covering a rectangle, on the die-wide grid. */
export function straps(x0: number, z0: number, x1: number, z1: number, seg: number) {
  const v: Seg[] = []
  const h: Seg[] = []
  for (let j = Math.ceil(x0 / STRAP.vx - 0.5); (j + 0.5) * STRAP.vx < x1; j++)
    for (let z = z0; z < z1 - 1e-9; z += seg) v.push({ x: (j + 0.5) * STRAP.vx, z: z + seg / 2, l: seg, w: STRAP.vw, along: 'z' })
  for (let j = Math.ceil(z0 / STRAP.hz - 0.5); (j + 0.5) * STRAP.hz < z1; j++)
    for (let x = x0; x < x1 - 1e-9; x += seg) h.push({ x: x + seg / 2, z: (j + 0.5) * STRAP.hz, l: seg, w: STRAP.hw, along: 'x' })
  return { v, h }
}

const rect = (g: Ctx, s: Seg) => {
  if (s.along === 'x') g.fillRect(s.x - s.l / 2, s.z - s.w / 2, s.l, s.w)
  else g.fillRect(s.x - s.w / 2, s.z - s.l / 2, s.w, s.l)
}

/** A macro: a dark block with a few sub-blocks and a comb of pins along one edge. */
function paintMacro(g: Ctx, m: Mode, b: Blk, detail: boolean) {
  ink(g, m, 'macro')
  g.fillRect(b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0)
  if (!detail) return
  const w = b.x1 - b.x0
  const h = b.z1 - b.z0
  ink(g, m, 'macroLine', 0.8)
  g.lineWidth = 1.5 * um
  g.strokeRect(b.x0 + 4 * um, b.z0 + 4 * um, w - 8 * um, h - 8 * um)
  const subs = [
    [0.06, 0.18, 0.4, 0.5],
    [0.5, 0.18, 0.44, 0.3],
    [0.5, 0.54, 0.2, 0.32],
    [0.74, 0.54, 0.2, 0.32],
  ]
  for (const [sx, sz, sw, sh] of subs) {
    ink(g, m, 'chan')
    g.fillRect(b.x0 + sx * w, b.z0 + sz * h, sw * w, sh * h)
    ink(g, m, 'macroLine', 0.55)
    g.lineWidth = 1 * um
    g.strokeRect(b.x0 + sx * w, b.z0 + sz * h, sw * w, sh * h)
  }
  ink(g, m, 'wire', 0.9)
  for (let x = b.x0 + 10 * um; x < b.x1 - 10 * um; x += 4 * um) g.fillRect(x, b.z0 + 6 * um, 1.6 * um, 10 * um)
}

/**
 * Paints one tile with its centre at the canvas transform's origin, in metres. With detail, every
 * cell and wire; without, each block's average tone (for the whole-die texture).
 */
export function paintTile(g: Ctx, m: Mode, detail: boolean) {
  const L = tileLayout()
  const T = TILE.size / 2
  ink(g, m, 'chan')
  g.fillRect(-T, -T, 2 * T, 2 * T)
  // a bus round the tile's edge
  if (detail) {
    ink(g, m, 'wire', 0.75)
    for (let k = 0; k < 6; k++) {
      const d = T - 8 * um - k * 4.5 * um
      g.fillRect(-d, -d, 2 * d, 1.6 * um)
      g.fillRect(-d, d - 1.6 * um, 2 * d, 1.6 * um)
      g.fillRect(-d, -d, 1.6 * um, 2 * d)
      g.fillRect(d - 1.6 * um, -d, 1.6 * um, 2 * d)
    }
  } else {
    ink(g, m, 'wire', 0.25)
    g.fillRect(-T, -T, 2 * T, 2 * T)
    ink(g, m, 'chan')
    g.fillRect(-T + 40 * um, -T + 40 * um, 2 * T - 80 * um, 2 * T - 80 * um)
  }
  for (const b of L.blocks) {
    if (b.kind === 'macro') {
      paintMacro(g, m, b, detail)
      continue
    }
    ink(g, m, detail ? 'gap' : b.kind)
    g.fillRect(b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0)
  }
  if (!detail) {
    paintStraps(g, m, -T, -T, T, T, 1)
    g.globalAlpha = 1
    return
  }
  // cells, grouped by tone so the canvas changes colour only a few times
  const byTone: Cell[][] = CELL_TONES.map(() => [])
  for (const c of L.cells) byTone[c.tone].push(c)
  byTone.forEach((list, ti) => {
    g.globalAlpha = 1
    g.fillStyle = m === 0 ? CELL_TONES[ti] : MAT.cell[1]
    for (const c of list) g.fillRect(c.x - c.w * 0.43, c.z + ROW * 0.12, c.w * 0.86, ROW * 0.76)
  })
  ink(g, m, 'rail', 0.85)
  for (const s of L.rails) rect(g, s)
  // the wiring: the stage builds the same wires in 3D over the window, then lifts them away
  for (const [key, list] of [
    ['m2', L.m2],
    ['via', L.vias],
    ['m3', L.m3],
  ] as const) {
    ink(g, m, key, key === 'm3' ? 0.85 : 0.9)
    for (const s of list) rect(g, s)
  }
  paintStraps(g, m, -T, -T, T, T, 0.6)
  g.globalAlpha = 1
}

function paintStraps(g: Ctx, m: Mode, x0: number, z0: number, x1: number, z1: number, a: number) {
  const { v, h } = straps(x0, z0, x1, z1, Math.max(x1 - x0, z1 - z0))
  ink(g, m, 'strap', a * 0.92)
  for (const s of [...h, ...v]) rect(g, s)
}

/** One tile, in full detail: laid over every tile of the array when the camera comes close. */
export function tileCanvas(lite: boolean, m: Mode) {
  const N = lite ? 1024 : 2048
  const s = N / TILE.size
  const [c, raw] = canvas(N, N)
  raw.setTransform(s / MICRO, 0, 0, s / MICRO, N / 2, N / 2)
  paintTile(micro(raw), m, true)
  return c
}

/** A painted canvas as a texture: colour (sRGB) or packed maps (linear). */
export const canvasTexture = (c: HTMLCanvasElement, m: Mode) => tex(c, m === 0)

/* ------------------------------------------------------------ the whole die */

const CORE = 0.0101
const ARRAY = (TILE.n * TILE.pitch) / 2

/** A spiral inductor, the kind of thing an analog block shows from above. */
function coil(g: Ctx, cx: number, cz: number, r0: number, turns: number, w: number) {
  g.lineWidth = w
  g.beginPath()
  let r = r0
  let x = cx - r
  let z = cz - r
  g.moveTo(x, z)
  for (let k = 0; k < turns * 4; k++) {
    const side = k % 4
    if (side === 0) x = cx + r
    else if (side === 1) z = cz + r
    else if (side === 2) x = cx - r
    else {
      r -= w * 1.9
      z = cz - r
    }
    g.lineTo(x, z)
  }
  g.stroke()
}

function paintDie(g: Ctx, raw: Ctx, m: Mode, N: number, tile: HTMLCanvasElement) {
  const H = DIE.w / 2
  ink(g, m, 'si')
  g.fillRect(-H, -H, 2 * H, 2 * H)
  // seal ring and scribe edge
  ink(g, m, 'seal', 0.9)
  g.lineWidth = 0.00003
  g.strokeRect(-H + 0.00009, -H + 0.00009, 2 * H - 0.00018, 2 * H - 0.00018)
  g.strokeRect(-H + 0.00016, -H + 0.00016, 2 * H - 0.00032, 2 * H - 0.00032)
  // pad ring: small square pads, I/O cells behind them
  const pitch = 0.00016
  const pad = 0.00009
  const n = Math.floor((2 * H - 0.0009) / pitch)
  for (let side = 0; side < 4; side++) {
    g.save()
    g.rotate((side * Math.PI) / 2)
    for (let k = 0; k < n; k++) {
      const t = (k - (n - 1) / 2) * pitch
      ink(g, m, 'io')
      g.fillRect(t - pitch * 0.42, -H + 0.00042, pitch * 0.84, 0.00034)
      ink(g, m, 'ioLine', 0.8)
      for (let q = 0; q < 4; q++) g.fillRect(t - pitch * 0.36 + q * pitch * 0.22, -H + 0.00046, pitch * 0.06, 0.00026)
      ink(g, m, 'pad')
      g.fillRect(t - pad / 2, -H + 0.00024, pad, pad)
      ink(g, m, 'padIn')
      g.fillRect(t - pad * 0.32, -H + 0.00024 + pad * 0.18, pad * 0.64, pad * 0.64)
    }
    g.restore()
  }
  // the core: a power ring, then the blocks
  ink(g, m, 'strap', 0.9)
  g.lineWidth = 0.00008
  g.strokeRect(-CORE - 0.00012, -CORE - 0.00012, 2 * CORE + 0.00024, 2 * CORE + 0.00024)
  ink(g, m, 'logic')
  g.fillRect(-CORE, -CORE, 2 * CORE, 2 * CORE)

  const block = (x0: number, z0: number, x1: number, z1: number, kind: 'logic' | 'data' | 'macro' | 'io') => {
    ink(g, m, kind === 'io' ? 'io' : kind)
    g.fillRect(x0, z0, x1 - x0, z1 - z0)
    ink(g, m, 'chan', 0.9)
    g.lineWidth = 0.00004
    g.strokeRect(x0, z0, x1 - x0, z1 - z0)
  }
  const edge = ARRAY + 0.00018
  // left: four interface blocks, each with eight identical lanes
  for (let k = 0; k < 4; k++) {
    const z0 = -CORE + k * ((2 * CORE) / 4) + 0.00008
    const z1 = z0 + (2 * CORE) / 4 - 0.00016
    block(-CORE, z0, -edge, z1, 'io')
    for (let q = 0; q < 8; q++) {
      const lz = z0 + 0.0002 + (q * (z1 - z0 - 0.0004)) / 8
      ink(g, m, 'macro')
      g.fillRect(-CORE + 0.00012, lz, (CORE - edge) * 0.62, (z1 - z0 - 0.0004) / 8 - 0.00006)
      ink(g, m, 'ioLine', 0.85)
      for (let w = 0; w < 5; w++) g.fillRect(-CORE + 0.00016, lz + 0.00004 + w * 0.00007, (CORE - edge) * 0.55, 0.00002)
    }
    ink(g, m, 'logic')
    g.fillRect(-CORE + (CORE - edge) * 0.66, z0 + 0.00012, (CORE - edge) * 0.3, z1 - z0 - 0.00024)
  }
  // right: two interface blocks, and an analog block with two spiral inductors between them
  block(edge, -CORE, CORE, -0.0034, 'io')
  block(edge, 0.0034, CORE, CORE, 'io')
  for (const [z0, z1] of [
    [-CORE, -0.0034],
    [0.0034, CORE],
  ]) {
    for (let q = 0; q < 6; q++) {
      const lz = z0 + 0.0003 + (q * (z1 - z0 - 0.0006)) / 6
      ink(g, m, 'macro')
      g.fillRect(edge + 0.00015, lz, (CORE - edge) * 0.7, (z1 - z0 - 0.0006) / 6 - 0.00008)
      ink(g, m, 'ioLine', 0.85)
      for (let w = 0; w < 4; w++) g.fillRect(edge + 0.0002, lz + 0.00005 + w * 0.00008, (CORE - edge) * 0.64, 0.00002)
    }
  }
  block(edge, -0.0031, CORE, 0.0031, 'macro')
  ink(g, m, 'coil', 0.95)
  coil(g, (edge + CORE) / 2, -0.0015, 0.00085, 4, 0.00006)
  coil(g, (edge + CORE) / 2, 0.0015, 0.00085, 4, 0.00006)
  // top: six identical controllers; bottom: a logic block with three macros and the marking
  const bw = (2 * edge) / 6
  for (let k = 0; k < 6; k++) {
    const x0 = -edge + k * bw + 0.00006
    block(x0, -CORE, x0 + bw - 0.00012, -edge, 'logic')
    ink(g, m, 'macro')
    g.fillRect(x0 + bw * 0.12, -CORE + 0.0003, bw * 0.34, (CORE - edge) * 0.55)
    g.fillRect(x0 + bw * 0.54, -CORE + 0.0003, bw * 0.3, (CORE - edge) * 0.55)
    ink(g, m, 'macroLine', 0.7)
    g.lineWidth = 0.00002
    g.strokeRect(x0 + bw * 0.12, -CORE + 0.0003, bw * 0.34, (CORE - edge) * 0.55)
    g.strokeRect(x0 + bw * 0.54, -CORE + 0.0003, bw * 0.3, (CORE - edge) * 0.55)
  }
  block(-edge, edge, edge, CORE, 'logic')
  for (const [x0, w] of [
    [-edge + 0.0006, 0.0034],
    [-edge + 0.0046, 0.0026],
    [0.0018, 0.0031],
  ]) {
    ink(g, m, 'macro')
    g.fillRect(x0, edge + 0.0004, w, (CORE - edge) * 0.62)
    ink(g, m, 'macroLine', 0.7)
    g.lineWidth = 0.00002
    g.strokeRect(x0, edge + 0.0004, w, (CORE - edge) * 0.62)
  }
  // faint row texture over the logic outside the array
  ink(g, m, 'cell', 0.18)
  for (let z = -CORE; z < CORE; z += 0.00006) g.fillRect(-CORE, z, 2 * CORE, 0.000018)
  g.globalAlpha = 1

  // the compute array: every tile is the detailed tile, scaled down, so the close-up takes over seamlessly
  const s = N / DIE.w
  raw.save()
  raw.setTransform(1, 0, 0, 1, 0, 0)
  raw.globalAlpha = 1
  raw.imageSmoothingEnabled = true
  raw.imageSmoothingQuality = 'high'
  // halve it a few times first, so the final scale averages every cell instead of skipping some
  let src: HTMLCanvasElement = tile
  const target = TILE.size * s
  while (src.width / 2 >= target * 1.5) {
    const [h, hg] = canvas(src.width / 2, src.height / 2)
    hg.imageSmoothingQuality = 'high'
    hg.drawImage(src, 0, 0, h.width, h.height)
    src = h
  }
  for (let i = 0; i < TILE.n; i++)
    for (let j = 0; j < TILE.n; j++) {
      const cx = (i - (TILE.n - 1) / 2) * TILE.pitch
      const cz = (j - (TILE.n - 1) / 2) * TILE.pitch
      raw.drawImage(src, N / 2 + (cx - TILE.size / 2) * s, N / 2 + (cz - TILE.size / 2) * s, target, target)
    }
  raw.restore()
  // the power grid over everything outside the array
  g.save()
  g.beginPath()
  g.rect(-CORE, -CORE, 2 * CORE, 2 * CORE)
  g.rect(ARRAY, -ARRAY, -2 * ARRAY, 2 * ARRAY)
  g.clip('evenodd')
  ink(g, m, 'strap', 0.5)
  for (let x = -CORE + STRAP.vx / 2; x < CORE; x += STRAP.vx) g.fillRect(x - STRAP.vw / 2, -CORE, STRAP.vw, 2 * CORE)
  for (let z = -CORE + STRAP.hz / 2; z < CORE; z += STRAP.hz) g.fillRect(-CORE, z - STRAP.hw / 2, 2 * CORE, STRAP.hw)
  g.restore()
  // alignment marks and the part name
  ink(g, m, 'mark', 0.9)
  for (const [sx, sz] of [
    [-1, -1],
    [1, 1],
  ]) {
    const x = sx * (CORE - 0.00045)
    const z = sz * (CORE - 0.00045)
    g.fillRect(x - 0.00022, z - 0.00003, 0.00044, 0.00006)
    g.fillRect(x - 0.00003, z - 0.00022, 0.00006, 0.00044)
  }
  g.save()
  g.setTransform(1, 0, 0, 1, 0, 0)
  g.globalAlpha = 0.9
  g.font = `700 ${Math.round(0.00042 * s)}px "JetBrains Mono", ui-monospace, monospace`
  g.textAlign = 'right'
  g.textBaseline = 'alphabetic'
  g.fillText('PBL-1', (H + CORE - 0.0012) * s, (H + CORE - 0.0005) * s)
  g.font = `500 ${Math.round(0.00022 * s)}px "JetBrains Mono", ui-monospace, monospace`
  g.fillText('PREAMBL', (H + CORE - 0.0012) * s, (H + CORE - 0.0001) * s)
  g.restore()
}

/** The whole die, top face: colour and packed roughness/metal. */
export function dieCanvas(lite: boolean, m: Mode, tile: HTMLCanvasElement) {
  const N = lite ? 2048 : 3072
  const s = N / DIE.w
  const [c, raw] = canvas(N, N)
  raw.setTransform(s / MICRO, 0, 0, s / MICRO, N / 2, N / 2)
  paintDie(micro(raw), raw, m, N, tile)
  return c
}

/**
 * The tops of the standard cells, tileable, two kinds stacked: simple cells (top half) and larger
 * ones with split diffusion and more wiring (bottom half). Each is PATTERN.w by one row, mapped by
 * position, not by cell. Diffusion, gate fingers, contacts and first-metal links: textbook anatomy.
 */
export function cellPatternTexture() {
  const W = 512
  const H = 512
  const [c, raw] = canvas(W, H)
  const g = micro(raw)
  const sx = W / PATTERN.w
  const sz = H / 2 / PATTERN.h
  const r = rng(4)
  const P = 2.4 * um
  for (const kind of [0, 1]) {
    raw.setTransform(sx / MICRO, 0, 0, sz / MICRO, 0, (kind * H) / 2)
    g.fillStyle = '#0A1834'
    g.fillRect(0, 0, PATTERN.w, PATTERN.h)
    // diffusion: two strips, one each side of the row's middle; broken into islands in the larger cells
    g.fillStyle = '#1C3D72'
    if (kind === 0) {
      g.fillRect(0, 1.4 * um, PATTERN.w, 3.6 * um)
      g.fillRect(0, 7 * um, PATTERN.w, 3.6 * um)
    } else {
      for (let x = 0; x < PATTERN.w; x += 6 * P) {
        g.fillRect(x + 0.4 * um, 1.4 * um, 4 * P, 3.6 * um)
        g.fillRect(x + 0.4 * um + P, 7 * um, 4 * P, 3.6 * um)
      }
    }
    // gate fingers across both
    g.fillStyle = '#4672B6'
    for (let x = 0.7 * um; x < PATTERN.w; x += P) g.fillRect(x, 0.8 * um, 0.9 * um, 10.4 * um)
    // contacts and first-metal links
    for (let x = 0; x < PATTERN.w - 1 * um; x += P) {
      if (r() < (kind ? 0.45 : 0.28)) {
        g.fillStyle = '#6683BF'
        g.fillRect(x + 1.65 * um, 2.2 * um, 0.7 * um, 7.6 * um)
      }
      g.fillStyle = '#AEC0E3'
      if (r() < 0.7) g.fillRect(x + 1.75 * um, 2.6 * um, 0.55 * um, 0.55 * um)
      if (r() < 0.7) g.fillRect(x + 1.75 * um, 8.85 * um, 0.55 * um, 0.55 * um)
    }
    g.fillStyle = '#8CAAE6'
    for (let k = 0; k < (kind ? 6 : 3); k++) {
      const x = r() * (PATTERN.w - 6 * um)
      g.fillRect(x, 5.4 * um, (2 + r() * 5) * um, 0.8 * um)
    }
  }
  return tex(c, true, true)
}

/**
 * What lies under the 3D cells once the wiring above them has been lifted away: the gaps
 * between rows and the power rails, one row tall, repeated down the window.
 */
export function railTextures() {
  const H = 96
  const out = ([0, 1] as Mode[]).map((m) => {
    const [c, g] = canvas(4, H)
    const s = H / ROW
    g.setTransform(1, 0, 0, s, 0, 0)
    ink(g, m, 'gap')
    g.fillRect(0, 0, 4, ROW)
    ink(g, m, 'rail', 0.85)
    g.fillRect(0, 0, 4, WIDTH.rail / 2)
    g.fillRect(0, ROW - WIDTH.rail / 2, 4, WIDTH.rail / 2)
    const t = tex(c, m === 0, true)
    t.anisotropy = 4
    return t
  })
  return { color: out[0], orm: out[1] }
}

/** Alpha for anything laid over the window: opaque inside, fading out at its edge. */
export function windowAlpha(rx: number, rz: number) {
  const N = 128
  const [c, g] = canvas(N, N)
  const img = g.createImageData(N, N)
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const v = Math.round(255 * edgeFade((((i + 0.5) / N) * 2 - 1) * rx, (((j + 0.5) / N) * 2 - 1) * rz, rx, rz))
      const k = (j * N + i) * 4
      img.data[k] = img.data[k + 1] = img.data[k + 2] = v
      img.data[k + 3] = 255
    }
  g.putImageData(img, 0, 0)
  const t = new CanvasTexture(c)
  t.colorSpace = NoColorSpace
  return t
}
