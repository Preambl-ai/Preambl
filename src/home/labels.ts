import { Box3, Vector3 } from 'three'
import { BEATS, windowed } from './timeline'
import type { Stage } from './stage/Stage'

/**
 * Small monospace annotations with 1px leader lines, the same in every scene.
 * Each label is pinned to a point in the 3D world and positioned in CSS pixels every frame.
 */
interface LabelDef {
  id: string
  text: string
  anchor: (w: Stage) => Vector3 | undefined
  /** Offset from the anchor to the label, in px (desktop). Mobile uses a scaled copy. */
  dx: number
  dy: number
  /** Optional offsets for narrow screens (px). */
  m?: [number, number]
  win: readonly [number, number, number, number]
  /** Hide on narrow screens when the scene would get crowded. */
  desktopOnly?: boolean
}

const GATES_IN = BEATS.gateLabels
const COMPARE = [0.93, 0.94, 0.97, 0.985] as const

export const LABELS: LabelDef[] = [
  { id: 'memory', text: 'Memory', anchor: (w) => w.anchors['module.memory'], dx: 70, dy: -64, m: [-36, 56], win: BEATS.partLabels },
  { id: 'processor', text: 'Processor', anchor: (w) => w.anchors['module.processor'], dx: -60, dy: -80, win: BEATS.partLabels },
  { id: 'battery', text: 'Battery', anchor: (w) => w.anchors['module.battery'], dx: 70, dy: 40, m: [40, 50], win: BEATS.partLabels },
  { id: 'stream', text: 'weights: fetched from memory, every inference', anchor: (w) => w.anchors['module.stream'], dx: 70, dy: 70, win: BEATS.streamLabel },
  { id: 'die', text: 'Processor die', anchor: (w) => w.anchors['chip.die'], dx: 70, dy: 50, m: [30, 60], win: BEATS.dieLabel },
  { id: 'weight', text: 'Weight 1010 0101', anchor: (w) => w.anchors['chip.weight'], dx: 64, dy: -36, win: GATES_IN },
  { id: 'input', text: 'Input', anchor: (w) => w.anchors['chip.input'], dx: 0, dy: -44, win: GATES_IN },
  { id: 'and', text: 'AND', anchor: (w) => w.anchors['chip.and'], dx: -54, dy: 0, win: GATES_IN },
  { id: 'adder', text: 'Full adder', anchor: (w) => w.anchors['chip.adder'], dx: 64, dy: 0, win: GATES_IN, desktopOnly: true },
  { id: 'xor', text: 'XOR', anchor: (w) => w.anchors['chip.xor'], dx: 64, dy: 10, win: GATES_IN },
  { id: 'result', text: 'Result', anchor: (w) => w.anchors['chip.result'], dx: 0, dy: 40, win: [0.886, 0.891, BEATS.gateLabels[2], BEATS.gateLabels[3]] },
  { id: 'mem2', text: 'Memory', anchor: (w) => w.anchors['chip.memory'], dx: 0, dy: -36, win: COMPARE },
  { id: 'proc2', text: 'Processor', anchor: (w) => w.anchors['chip.processor'], dx: 0, dy: -36, win: COMPARE },
  { id: 'capL', text: 'Weights fetched from memory', anchor: (w) => w.anchors['chip.capLeft'], dx: 0, dy: 26, win: COMPARE },
  { id: 'capR', text: 'Weights in the gates', anchor: (w) => w.anchors['chip.capRight'], dx: 0, dy: 26, win: COMPARE },
]

/** Builds the label DOM inside `root` and returns a per-frame updater. */
export function mountLabels(root: HTMLElement, mobile: () => boolean) {
  const bracket = mountBracket(root)
  const els = LABELS.map((def) => {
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

  return (p: number, world: Stage) => {
    bracket(p, world)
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
 * The recognition bracket: four corner marks that close in around the mug while the robot
 * works out what it is, with the result in the same mono type as the labels.
 */
function mountBracket(root: HTMLElement) {
  const el = document.createElement('div')
  el.className = 'hs-bracket'
  el.setAttribute('aria-hidden', 'true')
  el.innerHTML = '<i></i><i></i><i></i><i></i><span class="hs-label__text">mug</span>'
  root.appendChild(el)
  const box = new Box3()
  const corner = new Vector3()
  const pt = { x: 0, y: 0, behind: false }
  let shown = false
  return (p: number, world: Stage) => {
    const a = windowed(p, ...BEATS.classify)
    if (a < 0.001) {
      if (shown) {
        el.style.visibility = 'hidden'
        el.style.opacity = '0'
        shown = false
      }
      return
    }
    box.copy(world.studio.mugBox)
    let x0 = Infinity
    let y0 = Infinity
    let x1 = -Infinity
    let y1 = -Infinity
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z)
      world.project(corner, pt)
      x0 = Math.min(x0, pt.x)
      y0 = Math.min(y0, pt.y)
      x1 = Math.max(x1, pt.x)
      y1 = Math.max(y1, pt.y)
    }
    // the marks start loose and settle onto the mug as the bracket fades in
    const rise = Math.min(1, (p - BEATS.classify[0]) / (BEATS.classify[1] - BEATS.classify[0]))
    const pad = 10 + 18 * (1 - Math.max(0, rise))
    el.style.visibility = 'visible'
    el.style.opacity = a.toFixed(3)
    el.style.transform = `translate3d(${(x0 - pad).toFixed(1)}px, ${(y0 - pad).toFixed(1)}px, 0)`
    el.style.width = `${(x1 - x0 + pad * 2).toFixed(1)}px`
    el.style.height = `${(y1 - y0 + pad * 2).toFixed(1)}px`
    shown = true
  }
}
