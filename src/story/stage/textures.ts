import { CanvasTexture, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, type Texture } from 'three'
import { paintBoard, substrateCaps, type BoardLayout, type Region } from './board'
import { PKG } from './dims'
import { P, rng } from './math'

type Ctx = CanvasRenderingContext2D

function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!]
}
function tex(c: HTMLCanvasElement, opts: { srgb?: boolean; repeat?: boolean; aniso?: number } = {}): Texture {
  const t = new CanvasTexture(c)
  t.colorSpace = opts.srgb === false ? NoColorSpace : SRGBColorSpace
  t.anisotropy = opts.aniso ?? 8
  t.minFilter = LinearMipmapLinearFilter
  if (opts.repeat) t.wrapS = t.wrapT = RepeatWrapping
  return t
}

/* ------------------------------------------------------------ compute module */

/** The board's colour map and its packed height/roughness/metal map, for one region of the board. */
export function boardTextures(L: BoardLayout, R: Region, W: number) {
  const H = Math.round((W * (R.z1 - R.z0)) / (R.x1 - R.x0))
  const [c1, g1] = canvas(W, H)
  paintBoard(g1, L, 'color', R, W, H)
  const [c2, g2] = canvas(W, H)
  paintBoard(g2, L, 'orm', R, W, H)
  return { color: tex(c1, { aniso: 16 }), orm: tex(c2, { srgb: false, aniso: 16 }) }
}

/** Only the memory bus traces, white on black: the glow that runs along them while weights move. */
export function busGlowTexture(L: BoardLayout, R: Region, W: number) {
  const H = Math.round((W * (R.z1 - R.z0)) / (R.x1 - R.x0))
  const [c, g] = canvas(W, H)
  paintBoard(g, L, 'glow', R, W, H)
  return tex(c, { srgb: false })
}

/**
 * The top of the processor package: fine routing in 45° steps from the capacitor rows in toward
 * the die, the lid's sealant line, pads under each capacitor, and a marking code in one corner.
 */
export function substrateTexture(lite: boolean) {
  const N = lite ? 1024 : 2048
  const half = PKG.substrate / 2
  const [c, g] = canvas(N, N)
  const s = N / PKG.substrate
  g.setTransform(s, 0, 0, s, half * s, half * s)
  g.fillStyle = '#26252C'
  g.fillRect(-half, -half, 2 * half, 2 * half)
  const r = rng(5)
  g.lineCap = 'round'
  g.lineJoin = 'round'
  const lw = Math.max(0.00007, 0.9 / s)
  for (let side = 0; side < 4; side++) {
    g.save()
    g.rotate((side * Math.PI) / 2)
    for (let i = 0; i < 34; i++) {
      const t = (i - 16.5) * 0.00078
      const t1 = t * 0.72
      const zs = 0.0166
      const pts: [number, number][] = [
        [t, 0.0216],
        [t, zs],
        [t1, zs - Math.abs(t - t1)],
        [t1, 0.0114],
      ]
      g.strokeStyle = '#1F1E24'
      g.lineWidth = lw * 3.2
      g.beginPath()
      pts.forEach(([x, z], k) => (k ? g.lineTo(x, z) : g.moveTo(x, z)))
      g.stroke()
      g.strokeStyle = r() < 0.2 ? '#4C4A59' : '#413F4C'
      g.lineWidth = lw
      g.stroke()
      g.fillStyle = '#392C8C'
      g.beginPath()
      g.arc(t1, 0.0114 + (i % 2) * 0.0005, lw * 1.4, 0, Math.PI * 2)
      g.fill()
    }
    g.restore()
  }
  // the die's underfill: a soft darker halo just past its edge
  g.filter = `blur(${(0.00045 * s).toFixed(1)}px)`
  g.fillStyle = '#1a191e'
  g.fillRect(-0.0118, -0.0118, 0.0236, 0.0236)
  g.filter = 'none'
  // the lid's sealant bead
  g.strokeStyle = 'rgba(150,163,186,0.32)'
  g.lineWidth = 0.00045
  g.beginPath()
  g.roundRect(-0.0177, -0.0177, 0.0354, 0.0354, 0.0016)
  g.stroke()
  g.strokeStyle = 'rgba(150,163,186,0.1)'
  g.lineWidth = 0.0009
  g.stroke()
  // pads under the capacitors
  g.fillStyle = '#B7B6BD'
  for (const p of substrateCaps()) {
    const off = p.l * 0.37
    const pl = p.l * 0.34
    const pw = p.s * 1.15
    for (const k of [-1, 1]) {
      if (p.vert) g.fillRect(p.x - pw / 2, p.z + k * off - pl / 2, pw, pl)
      else g.fillRect(p.x + k * off - pl / 2, p.z - pw / 2, pl, pw)
    }
  }
  // a marking code and a pin-one triangle
  g.fillStyle = 'rgba(165,180,206,0.6)'
  const cell = 0.00024
  for (let i = 0; i < 12; i++)
    for (let j = 0; j < 12; j++) {
      const edge = i === 0 || j === 0 || (i === 11 && j % 2 === 0) || (j === 11 && i % 2 === 0)
      if (edge || r() < 0.45) g.fillRect(-0.0208 + i * cell, -0.0208 + j * cell, cell * 0.92, cell * 0.92)
    }
  g.beginPath()
  g.moveTo(0.0212, 0.0182)
  g.lineTo(0.0212, 0.0212)
  g.lineTo(0.0182, 0.0212)
  g.closePath()
  g.fill()
  return tex(c, { aniso: 16 })
}

/** The top of a moulded package: matte epoxy, a pin-one dimple, a faint laser marking. */
export function packageTexture() {
  const N = 512
  const [c, g] = canvas(N, N)
  g.fillStyle = '#111114'
  g.fillRect(0, 0, N, N)
  const r = rng(8)
  for (let i = 0; i < 4000; i++) {
    g.fillStyle = `rgba(200,215,240,${0.01 + r() * 0.02})`
    g.fillRect(r() * N, r() * N, 1.5, 1.5)
  }
  g.fillStyle = '#09090A'
  g.beginPath()
  g.arc(N * 0.11, N * 0.12, N * 0.04, 0, Math.PI * 2)
  g.fill()
  g.strokeStyle = 'rgba(150,165,190,0.22)'
  g.lineWidth = 2
  g.stroke()
  g.fillStyle = 'rgba(150,165,190,0.26)'
  g.strokeStyle = 'rgba(150,165,190,0.26)'
  g.lineWidth = N * 0.012
  g.beginPath()
  g.arc(N * 0.27, N * 0.42, N * 0.055, 0, Math.PI * 2)
  g.stroke()
  g.font = `600 ${N * 0.1}px "JetBrains Mono", ui-monospace, monospace`
  g.textBaseline = 'middle'
  g.fillText('PBL', N * 0.37, N * 0.42)
  g.font = `500 ${N * 0.075}px "JetBrains Mono", ui-monospace, monospace`
  g.fillText('M7QX A41K', N * 0.2, N * 0.6)
  g.fillText('K2', N * 0.2, N * 0.72)
  return tex(c)
}

/** The heat spreader's top: fine machining rings and an engraved name. Multiplies the metal colour. */
export function lidTexture(mark = 'PREAMBL') {
  const N = 512
  const [c, g] = canvas(N, N)
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, N, N)
  for (let rr = 4; rr < N * 0.75; rr += 3) {
    g.strokeStyle = `rgba(0,0,0,${0.025 + 0.02 * Math.sin(rr * 0.37)})`
    g.lineWidth = 1
    g.beginPath()
    g.arc(N / 2, N / 2, rr, 0, Math.PI * 2)
    g.stroke()
  }
  g.fillStyle = 'rgba(30,42,66,0.42)'
  g.font = `700 ${N * 0.085}px "JetBrains Mono", ui-monospace, monospace`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(mark, N / 2, N * 0.64)
  g.lineWidth = N * 0.008
  g.strokeStyle = 'rgba(30,42,66,0.42)'
  g.strokeRect(N * 0.3, N * 0.72, N * 0.4, 0)
  return tex(c, { aniso: 16 })
}

/** Brushed metal: fine streaks along v. Multiplies the metal colour. */
export function brushedTexture() {
  const N = 512
  const [c, g] = canvas(N, N)
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, N, N)
  const r = rng(12)
  for (let i = 0; i < 900; i++) {
    const v = r()
    g.fillStyle = v < 0.5 ? `rgba(0,0,0,${0.015 + r() * 0.03})` : `rgba(255,255,255,${0.04 + r() * 0.08})`
    g.fillRect(r() * N, 0, 0.6 + r() * 1.4, N)
  }
  return tex(c, { aniso: 16 })
}

/** The battery pack's face: soft-touch housing, cell seams, a small printed label. */
export function batteryTexture() {
  const W = 1024
  const H = 320
  const [c, g] = canvas(W, H)
  g.fillStyle = '#201F26'
  g.fillRect(0, 0, W, H)
  const r = rng(4)
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(200,215,240,${r() * 0.025})`
    g.fillRect(r() * W, r() * H, 1, 1)
  }
  g.strokeStyle = 'rgba(0,0,0,0.45)'
  g.lineWidth = 3
  for (let k = 1; k < 4; k++) {
    g.beginPath()
    g.moveTo((W * k) / 4, H * 0.08)
    g.lineTo((W * k) / 4, H * 0.92)
    g.stroke()
  }
  g.strokeStyle = 'rgba(140,170,230,0.10)'
  g.lineWidth = 2
  g.beginPath()
  g.roundRect(W * 0.02, H * 0.08, W * 0.96, H * 0.84, 18)
  g.stroke()
  // the label
  g.fillStyle = '#2B2A32'
  g.beginPath()
  g.roundRect(W * 0.43, H * 0.3, W * 0.33, H * 0.4, 8)
  g.fill()
  g.fillStyle = 'rgba(200,214,238,0.75)'
  g.font = `700 ${H * 0.085}px "JetBrains Mono", ui-monospace, monospace`
  g.textBaseline = 'middle'
  g.fillText('PREAMBL', W * 0.455, H * 0.42)
  g.fillStyle = 'rgba(200,214,238,0.45)'
  g.font = `500 ${H * 0.06}px "JetBrains Mono", ui-monospace, monospace`
  g.fillText('BATTERY PACK', W * 0.455, H * 0.56)
  g.strokeStyle = 'rgba(200,214,238,0.45)'
  g.lineWidth = 2
  g.strokeRect(W * 0.685, H * 0.4, W * 0.045, H * 0.16)
  g.fillStyle = 'rgba(200,214,238,0.45)'
  g.fillRect(W * 0.73, H * 0.45, W * 0.008, H * 0.06)
  return tex(c, { aniso: 16 })
}

/** A flex cable: navy film, fine conductors along its length, a stiffener and contacts at v = 0. */
export function flexTexture() {
  const W = 256
  const H = 1024
  const [c, g] = canvas(W, H)
  g.fillStyle = '#32313B'
  g.fillRect(0, 0, W, H)
  g.fillStyle = 'rgba(160,178,210,0.32)'
  const n = 18
  for (let i = 0; i < n; i++) g.fillRect(W * 0.08 + (i * W * 0.84) / (n - 1) - 2, 0, 4, H)
  // the stiffener at the connector end (canvas bottom is v = 0)
  g.fillStyle = '#1D1D22'
  g.fillRect(0, H * 0.9, W, H * 0.1)
  g.fillStyle = '#B7B6BD'
  for (let i = 0; i < n; i++) g.fillRect(W * 0.08 + (i * W * 0.84) / (n - 1) - 4, H * 0.975, 8, H * 0.025)
  g.fillStyle = 'rgba(214,223,236,0.6)'
  g.font = `600 22px "JetBrains Mono", ui-monospace, monospace`
  g.textAlign = 'center'
  g.fillText('PBL', W / 2, H * 0.86)
  return tex(c)
}

/** A short pulse, bright at its head (u = 1) and fading back along its tail. */
export function pulseTexture() {
  const W = 128
  const H = 16
  const [c, g] = canvas(W, H)
  const img = g.createImageData(W, H)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1)
      const v = (y / (H - 1)) * 2 - 1
      const along = u < 0.9 ? Math.pow(u / 0.9, 2.2) : Math.max(0, 1 - (u - 0.9) / 0.1)
      const a = along * Math.exp(-v * v * 3.5)
      const i = (y * W + x) * 4
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(a * 255)
      img.data[i + 3] = 255
    }
  g.putImageData(img, 0, 0)
  return tex(c, { srgb: false })
}

/** The radio's shield can: stamped steel, brushed, with rows of vent holes. Multiplies the metal colour. */
export function shieldTexture() {
  const W = 512
  const H = 384
  const [c, g] = canvas(W, H)
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, W, H)
  const r = rng(6)
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(0,0,0,${0.02 + r() * 0.03})`
    g.fillRect(0, r() * H, W, 1)
  }
  g.fillStyle = '#3A3941'
  for (const [x0, y0] of [
    [0.08, 0.12],
    [0.66, 0.62],
  ])
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 4; j++) {
        g.beginPath()
        g.arc(W * x0 + i * 22, H * y0 + j * 22, 5, 0, Math.PI * 2)
        g.fill()
      }
  g.fillStyle = 'rgba(255,255,255,0.0)'
  g.strokeStyle = 'rgba(0,0,0,0.12)'
  g.lineWidth = 2
  g.strokeRect(W * 0.38, H * 0.32, W * 0.24, H * 0.32)
  return tex(c, { aniso: 16 })
}

/* ------------------------------------------------------------ die */

/** A soft round glow used under objects as a contact shadow, and for the background. */
export function radial(inner: string, outer: string, size = 512) {
  const [c, g] = canvas(size, size)
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  grad.addColorStop(0, inner)
  grad.addColorStop(1, outer)
  g.fillStyle = grad
  g.fillRect(0, 0, size, size)
  return tex(c)
}

/** A rectangle with soft edges (white inside, transparent outside), for pads under drawings. */
export function softRect(feather = 0.12, size = 256) {
  const [c, g] = canvas(size, size)
  const img = g.createImageData(size, size)
  const edge = (u: number) => {
    const d = Math.min(u, 1 - u) / feather
    const t = Math.min(1, Math.max(0, d))
    return t * t * (3 - 2 * t)
  }
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const a = edge((x + 0.5) / size) * edge((y + 0.5) / size)
      const i = (y * size + x) * 4
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(a * 255)
      img.data[i + 3] = 255
    }
  g.putImageData(img, 0, 0)
  return tex(c)
}

/** The scene background: near black with a faint violet glow in the middle. */
export function backdrop() {
  const W = 1024
  const H = 640
  const [c, g] = canvas(W, H)
  const grad = g.createRadialGradient(W * 0.55, H * 0.42, 0, W * 0.55, H * 0.42, W * 0.7)
  grad.addColorStop(0, '#16132a')
  grad.addColorStop(0.55, '#0b0a10')
  grad.addColorStop(1, P.deepSpace)
  g.fillStyle = grad
  g.fillRect(0, 0, W, H)
  return tex(c)
}
