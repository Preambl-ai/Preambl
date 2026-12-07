/**
 * Hero background: a field of 0s and 1s in mono type. The digits are drawn once, in white,
 * and a few flip every frame by redrawing just those cells. Their colour comes from tint layers
 * multiplied on top (see .hero__tint), so the violet glow moves on the compositor for free.
 */
const SHADES = [0.38, 0.62, 0.85, 1]

export function startGlyphField(canvas: HTMLCanvasElement, tint: HTMLElement | null, opts: { still: boolean }) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return () => {}
  let w = 0
  let h = 0
  let dpr = 1
  let cell = 14
  let px = 14
  let cols = 0
  let rows = 0
  let bits = new Uint8Array(0)
  let shade = new Uint8Array(0)
  let atlas: HTMLCanvasElement | null = null
  let visible = true
  let raf = 0
  let last = 0
  let tx = 0
  let ty = 0
  let mx = 0
  let my = 0

  const buildAtlas = () => {
    const a = document.createElement('canvas')
    a.width = px * 2
    a.height = px * SHADES.length
    const g = a.getContext('2d')!
    g.font = `${Math.round((cell < 15 ? 10.5 : 11) * dpr)}px "Geist Mono", ui-monospace, monospace`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    SHADES.forEach((s, l) => {
      g.fillStyle = `rgba(255,255,255,${s})`
      g.fillText('0', px * 0.5, px * (l + 0.5))
      g.fillText('1', px * 1.5, px * (l + 0.5))
    })
    atlas = a
  }

  const drawCell = (k: number) => {
    const i = k % cols
    const j = (k / cols) | 0
    const x = Math.round(i * cell * dpr)
    const y = Math.round(j * cell * dpr)
    ctx.clearRect(x, y, px, px)
    ctx.drawImage(atlas!, bits[k] * px, shade[k] * px, px, px, x, y, px, px)
  }

  const drawAll = () => {
    if (!atlas) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    for (let k = 0; k < bits.length; k++) drawCell(k)
  }

  const resize = () => {
    const r = canvas.getBoundingClientRect()
    w = r.width
    h = r.height
    dpr = Math.min(window.devicePixelRatio || 1, w < 700 ? 1.5 : 2)
    cell = w < 700 ? 15 : 14
    px = Math.ceil(cell * dpr)
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    cols = Math.ceil(w / cell) + 1
    rows = Math.ceil(h / cell) + 1
    bits = new Uint8Array(cols * rows)
    shade = new Uint8Array(cols * rows)
    for (let k = 0; k < bits.length; k++) {
      bits[k] = Math.random() < 0.5 ? 0 : 1
      shade[k] = (Math.random() * SHADES.length) | 0
    }
    buildAtlas()
    drawAll()
  }

  const loop = (t: number) => {
    raf = requestAnimationFrame(loop)
    if (!visible || document.hidden || !atlas) return
    // the glow leans toward the pointer
    mx += (tx - mx) * 0.05
    my += (ty - my) * 0.05
    if (tint) tint.style.transform = `translate3d(${(mx * 6).toFixed(2)}%, ${(my * 5).toFixed(2)}%, 0)`
    if (t - last < 50) return
    last = t
    const flips = Math.max(8, (bits.length * 0.005) | 0)
    for (let n = 0; n < flips; n++) {
      const k = (Math.random() * bits.length) | 0
      bits[k] ^= 1
      drawCell(k)
    }
  }

  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    tx = e.clientX / window.innerWidth - 0.5
    ty = e.clientY / window.innerHeight - 0.5
  }

  resize()
  const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting))
  io.observe(canvas)
  let size = ''
  const ro = new ResizeObserver(([e]) => {
    const next = `${Math.round(e.contentRect.width)}x${Math.round(e.contentRect.height)}`
    if (next === size) return
    size = next
    resize()
  })
  ro.observe(canvas)
  // Redraw once the mono face has loaded, so the digits are not left in a fallback font.
  document.fonts?.load('11px "Geist Mono"').then(() => {
    buildAtlas()
    drawAll()
  })

  if (!opts.still) {
    window.addEventListener('pointermove', onMove, { passive: true })
    raf = requestAnimationFrame(loop)
  }

  return () => {
    cancelAnimationFrame(raf)
    io.disconnect()
    ro.disconnect()
    window.removeEventListener('pointermove', onMove)
  }
}
