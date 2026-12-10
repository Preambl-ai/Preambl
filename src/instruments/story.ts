import { boardLabels, createBracket, createLabels, type LabelDef } from '@/story/labels'
import type { StoryConfig } from '@/story/types'
import type { Stage as InstrumentStage } from './stage/InstrumentStage'
import { BEATS, COPY, RAIL_STEPS, SCENES, SCENE_MIDPOINTS, SCROLL_VH, SCROLL_VH_MOBILE } from './timeline'

const NEVER = [2, 2, 2, 2] as const

/** Labels on the bench and the display, before the board. */
const benchLabels: LabelDef[] = [
  { id: 'source', text: 'Particle source', anchor: (w) => w.anchors['lab.source'], dx: -40, dy: -70, m: [-20, -56], win: BEATS.sourceLabels },
  { id: 'detector', text: 'Detector', anchor: (w) => w.anchors['lab.crystal'], dx: 30, dy: -80, m: [20, -60], win: BEATS.sourceLabels },
  { id: 'box', text: 'Instrument', anchor: (w) => w.anchors['lab.box'], dx: 60, dy: 40, win: BEATS.sourceLabels, desktopOnly: true },
  { id: 'crystal', text: 'Scintillator crystal', anchor: (w) => w.anchors['lab.crystal'], dx: -50, dy: -70, m: [24, -122], win: BEATS.detectorLabels },
  { id: 'pmt', text: 'Photomultiplier tube', anchor: (w) => w.anchors['lab.pmt'], dx: 60, dy: -64, m: [0, -56], win: BEATS.detectorLabels },
  { id: 'pulse', text: 'Pulse', anchor: (w) => w.anchors['scope.trace'], dx: -60, dy: -30, m: [-40, -30], win: BEATS.traceLabels },
  { id: 'samples', text: 'Digital samples', anchor: (w) => w.anchors['scope.samples'], dx: 50, dy: -50, m: [30, -50], win: [BEATS.samples[0], BEATS.samples[1], BEATS.traceLabels[2], BEATS.traceLabels[3]] },
  { id: 'gamma', text: 'Gamma pulse', anchor: (w) => w.anchors['scope.gamma'], dx: 50, dy: -40, m: [30, -40], win: BEATS.shapeLabels },
  { id: 'tail', text: 'Tail', anchor: (w) => w.anchors['scope.tail'], dx: 40, dy: 50, m: [30, 46], win: BEATS.shapeLabels },
]

/** The instruments page: a particle from source to detector, its pulse, the FPGA, the gates. */
export const INSTRUMENTS: StoryConfig = {
  label: 'A particle, its pulse, and the hardware that classifies it',
  copy: COPY,
  railSteps: RAIL_STEPS,
  scrollVh: SCROLL_VH,
  scrollVhMobile: SCROLL_VH_MOBILE,
  fadeOut: BEATS.fadeOut,
  scenes: SCENES,
  midpoints: SCENE_MIDPOINTS,
  loadStage: () => import('./stage/InstrumentStage').then((m) => m.Stage),
  mountLabels(root, mobile) {
    const bracket = createBracket(root, 'Neutron', BEATS.classify, (w) => (w as InstrumentStage).scopeCorners)
    const labels = createLabels(
      root,
      [
        ...benchLabels,
        ...boardLabels(
          { ...BEATS, resultIn: [0.886, 0.891] },
          {
            processor: { text: 'FPGA', dx: -190, dy: -95, m: [-90, -70] },
            memory: { win: NEVER },
            battery: { win: NEVER },
            input: { text: 'Pulse samples' },
            result: { text: 'Neutron' },
            die: { text: 'FPGA die' },
          },
        ),
      ],
      mobile,
    )
    return (p, w) => {
      bracket(p, w)
      labels(p, w)
    }
  },
}
