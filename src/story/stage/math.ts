import { Color } from 'three'
/** The site palette: near-black surfaces, violet light. */
export const P = {
  deepSpace: '#050507',
  navy: '#0d0e12',
  steel: '#2a2933',
  signal: '#8b7cf6', // violet
  starlight: '#b7a6ff', // lavender
  mist: '#ededed',
  white: '#ffffff',
} as const

/** Preambl's mark as bits: 1010 0101. The loader, the progress rail and the weight bars all use it. */
export const BITS = [1, 0, 1, 0, 0, 1, 0, 1] as const

export const col = (hex: string) => new Color(hex)
/** A colour pushed past 1.0, so it reaches the bloom threshold. Only LEDs and pulses use this. */
export const glow = (hex: string, k: number) => new Color(hex).multiplyScalar(k)

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export function smoothstep(a: number, b: number, x: number) {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
/** Smoother than smoothstep: zero velocity and acceleration at both ends. */
export function smootherstep(a: number, b: number, x: number) {
  const t = clamp01((x - a) / (b - a))
  return t * t * t * (t * (t * 6 - 15) + 10)
}
/** In over [a,b], hold, out over [c,d]. */
export function windowed(p: number, a: number, b: number, c: number, d: number) {
  return smoothstep(a, b, p) * (1 - smoothstep(c, d, p))
}

/** Seeded random numbers, so every texture and layout is the same on every visit. */
export function rng(seed = 1) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Monotone cubic Hermite interpolation (Fritsch-Carlson) through (xs[i], ys[i]).
 * It never overshoots between keys, so a held value stays held and a move never swings past its target.
 */
export function monotone(xs: number[], ys: number[]) {
  const n = xs.length
  const d = xs.slice(1).map((x, i) => (ys[i + 1] - ys[i]) / (x - xs[i]))
  const m = ys.map((_, i) => {
    if (i === 0) return d[0]
    if (i === n - 1) return d[n - 2]
    return d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])
  })
  return (x: number) => {
    if (x <= xs[0]) return ys[0]
    if (x >= xs[n - 1]) return ys[n - 1]
    let i = 0
    while (i < n - 2 && x > xs[i + 1]) i++
    const h = xs[i + 1] - xs[i]
    const t = (x - xs[i]) / h
    const t2 = t * t
    const t3 = t2 * t
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1]
  }
}
