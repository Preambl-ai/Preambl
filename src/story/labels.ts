import { Box3, Vector3 } from 'three'
import { windowed } from './stage/math'
import type { Engine } from './stage/Engine'

type Win4 = readonly [number, number, number, number]

/**
 * Small monospace annotations with 1px leader lines, the same in every scene.
 * Each label is pinned to a point in the 3D world and positioned in CSS pixels every frame.
 */
export interface LabelDef {
  id: string
  text: string
  anchor: (w: Engine) => Vector3 | undefined
  /** Offset from the anchor to the label, in px (desktop). Mobile uses a scaled copy. */
  dx: number
  dy: number
  /** Optional offsets for narrow screens (px). */
  m?: [number, number]
  win: Win4
  /** Hide on narrow screens when the scene would get crowded. */
  desktopOnly?: boolean
}

/** The scroll windows of the board and chip labels. */
export interface BoardLabelBeats {
  partLabels: Win4
  streamLabel: Win4
  dieLabel: Win4
  gateLabels: Win4
  /** when the result label comes in (it goes with the other gate labels) */
  resultIn: readonly [number, number]
}

/** Labels for the compute module and the chip, shared by every story. Offsets can be overridden by id. */
export function boardLabels(B: BoardLabelBeats, over: Record<string, Partial<LabelDef>> = {}): LabelDef[] {
  const G = B.gateLabels
  const defs: LabelDef[] = [
    { id: 'memory', text: 'Memory', anchor: (w) => w.anchors['module.memory'], dx: 70, dy: -64, m: [-36, 56], win: B.partLabels },
    { id: 'processor', text: 'Processor', anchor: (w) => w.anchors['module.processor'], dx: -60, dy: -80, win: B.partLabels },
    { id: 'battery', text: 'Battery', anchor: (w) => w.anchors['module.battery'], dx: 70, dy: 40, m: [40, 50], win: B.partLabels },
    { id: 'stream', text: 'weights: fetched from memory, every inference', anchor: (w) => w.anchors['module.stream'], dx: 70, dy: 70, win: B.streamLabel },
    { id: 'die', text: 'Processor die', anchor: (w) => w.anchors['chip.die'], dx: 70, dy: 50, m: [30, 60], win: B.dieLabel },
    { id: 'weight', text: 'Weight 1010 0101', anchor: (w) => w.anchors['chip.weight'], dx: 64, dy: -36, win: G },
    { id: 'input', text: 'Input', anchor: (w) => w.anchors['chip.input'], dx: 0, dy: -44, win: G },
    { id: 'and', text: 'AND', anchor: (w) => w.anchors['chip.and'], dx: -54, dy: 0, win: G },
    { id: 'adder', text: 'Full adder', anchor: (w) => w.anchors['chip.adder'], dx: 64, dy: 0, win: G, desktopOnly: true },
    { id: 'xor', text: 'XOR', anchor: (w) => w.anchors['chip.xor'], dx: 64, dy: 10, win: G },
    { id: 'result', text: 'Result', anchor: (w) => w.anchors['chip.result'], dx: 0, dy: 40, win: [B.resultIn[0], B.resultIn[1], G[2], G[3]] },
  ]
  return defs.map((d) => ({ ...d, ...over[d.id] }))
}

/** Builds the label DOM inside `root` and returns a per-frame updater. */
export function createLabels(root: HTMLElement, defs: LabelDef[], mobile: () => boolean) {
  const els = defs.map((def) => {
    const el = document.createElement('div')
    el.className = 'hs-label'
    el.setAttribute('aria-hidden', 'true')
    el.innerHTML = `<svg class="hs-label__lead" overflow="visible"><circle r="2" cx="0" cy="0"/><line x1="0" y1="0"/></svg><span class="hs-label__text"></span>`
    ;(el.querySelector('.hs-label__text') as HTMLElement).textContent = def.text
    root.appendChild(el)
    return {
      def,
      el,
      line: el.querySelector('line') as SVGLineElement,
      text: el.querySelector('.hs-label__text') as HTMLElement,
      last: '',
      shown: false,
      width: 0,
    }
  })
  const pt = { x: 0, y: 0, behind: false }

  return (p: number, world: Engine) => {
    const m = mobile()
    const k = m ? 0.6 : 1
    for (const L of els) {
      const a = L.def.desktopOnly && m ? 0 : windowed(p, ...L.def.win)
      const anchor = a > 0.001 ? L.def.anchor(world) : undefined
      if (!anchor) {
        if (L.shown) {
          L.el.style.opacity = '0'
          L.el.style.visibility = 'hidden'
          L.shown = false
        }
        continue
      }
      world.project(anchor, pt)
      if (pt.behind) continue
      let dx = m && L.def.m ? L.def.m[0] : L.def.dx * k
      const dy = m && L.def.m ? L.def.m[1] : L.def.dy * k
      // keep the text on screen: if it would run off one side, point the leader the other way
      const w = (L.width ||= L.text.offsetWidth || 120)
      const vw = world.canvas.clientWidth
      if (dx > 0 && pt.x + dx + 6 + w > vw - 10) dx = -dx
      else if (dx < 0 && pt.x + dx - 6 - w < 10) dx = -dx
      else if (dx === 0 && (pt.x - w / 2 < 10 || pt.x + w / 2 > vw - 10)) dx = pt.x < vw / 2 ? 28 : -28
      // if it still runs off (long text on a narrow screen), slide the text inward along its line
      const left = pt.x + dx + (dx > 0 ? 6 : dx < 0 ? -6 - w : -w / 2)
      const shift = Math.round(Math.max(0, 10 - left) - Math.max(0, left + w - (vw - 10)))
      L.el.style.visibility = 'visible'
      L.el.style.opacity = a.toFixed(3)
      L.el.style.transform = `translate3d(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px, 0)`
      const key = `${dx}|${dy}|${shift}`
      if (key !== L.last) {
        L.last = key
        L.line.setAttribute('x2', String(dx))
        L.line.setAttribute('y2', String(dy))
        // text sits just past the end of the leader, on the side it points to
        const tx = dx > 0 ? '6px' : dx < 0 ? 'calc(-100% - 6px)' : '-50%'
        const ty = dx !== 0 ? '-50%' : dy < 0 ? 'calc(-100% - 5px)' : '5px'
        L.text.style.transform = `translate(${dx + shift}px, ${dy}px) translate(${tx}, ${ty})`
        if (!shift) L.width = 0 // re-measure after a layout change
      }
      L.shown = true
    }
  }
}

/**
 * The recognition bracket: four corner marks that close in around an object while the machine
 * works out what it is, with the result in the same mono type as the labels.
 * `box` gives the object's bounds in world space.
 */
export function createBracket(root: HTMLElement, text: string, win: Win4, box: (w: Engine) => Box3 | Vector3[]) {
  const el = document.createElement('div')
  el.className = 'hs-bracket'
  el.setAttribute('aria-hidden', 'true')
  el.innerHTML = '<i></i><i></i><i></i><i></i><span class="hs-label__text"></span>'
  ;(el.querySelector('.hs-label__text') as HTMLElement).textContent = text
  root.appendChild(el)
  const b = new Box3()
  const corner = new Vector3()
  const pt = { x: 0, y: 0, behind: false }
  let shown = false
  return (p: number, world: Engine) => {
    const a = windowed(p, ...win)
    if (a < 0.001) {
      if (shown) {
        el.style.visibility = 'hidden'
        el.style.opacity = '0'
        shown = false
      }
      return
    }
    const src = box(world)
    const pts = Array.isArray(src) ? src : null
    if (!pts) b.copy(src as Box3)
    let x0 = Infinity
    let y0 = Infinity
    let x1 = -Infinity
    let y1 = -Infinity
    for (let i = 0; i < 8; i++) {
      if (pts) corner.copy(pts[i])
      else corner.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z)
      world.project(corner, pt)
      x0 = Math.min(x0, pt.x)
      y0 = Math.min(y0, pt.y)
      x1 = Math.max(x1, pt.x)
      y1 = Math.max(y1, pt.y)
    }
    // the marks start loose and settle onto the object as the bracket fades in
    const rise = Math.min(1, (p - win[0]) / (win[1] - win[0]))
    const pad = 10 + 18 * (1 - Math.max(0, rise))
    el.style.visibility = 'visible'
    el.style.opacity = a.toFixed(3)
    el.style.transform = `translate3d(${(x0 - pad).toFixed(1)}px, ${(y0 - pad).toFixed(1)}px, 0)`
    el.style.width = `${(x1 - x0 + pad * 2).toFixed(1)}px`
    el.style.height = `${(y1 - y0 + pad * 2).toFixed(1)}px`
    shown = true
  }
}
