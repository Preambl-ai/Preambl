import { boardLabels, createBracket, createLabels } from '@/story/labels'
import type { StoryConfig } from '@/story/types'
import type { Stage as DroneStage } from './stage/DroneStage'
import { BEATS, COPY, RAIL_STEPS, SCENES, SCENE_MIDPOINTS, SCROLL_VH, SCROLL_VH_MOBILE } from './timeline'

/** The drones page: a drone over a holographic landscape, the module in its hull, the chip, the gates. */
export const DRONES: StoryConfig = {
  label: 'A Preambl chip inside a drone',
  copy: COPY,
  railSteps: RAIL_STEPS,
  scrollVh: SCROLL_VH,
  scrollVhMobile: SCROLL_VH_MOBILE,
  fadeOut: BEATS.fadeOut,
  scenes: SCENES,
  midpoints: SCENE_MIDPOINTS,
  loadStage: () => import('./stage/DroneStage').then((m) => m.Stage),
  mountLabels(root, mobile) {
    const bracket = createBracket(root, 'vehicle', BEATS.classify, (w) => (w as DroneStage).vehicleCorners)
    const labels = createLabels(
      root,
      // the board is seen from behind the drone here, so memory and processor labels move off the cooler
      boardLabels({ ...BEATS, resultIn: [0.886, 0.891] }, { memory: { dx: -130, dy: -34, m: [-60, 40] }, processor: { dx: -190, dy: -95, m: [-90, -70] } }),
      mobile,
    )
    return (p, w) => {
      bracket(p, w)
      labels(p, w)
    }
  },
}
