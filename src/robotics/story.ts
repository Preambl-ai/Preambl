import { boardLabels, createBracket, createLabels } from '@/story/labels'
import type { StoryConfig } from '@/story/types'
import type { Stage as RobotStage } from './stage/RobotStage'
import { BEATS, COPY, RAIL_STEPS, SCENES, SCENE_MIDPOINTS, SCROLL_VH, SCROLL_VH_MOBILE } from './timeline'

/** The robotics page: a humanoid robot, the compute module in its chest, the chip, the gates. */
export const ROBOTICS: StoryConfig = {
  label: 'A Preambl chip inside a robot',
  copy: COPY,
  railSteps: RAIL_STEPS,
  scrollVh: SCROLL_VH,
  scrollVhMobile: SCROLL_VH_MOBILE,
  fadeOut: BEATS.fadeOut,
  scenes: SCENES,
  midpoints: SCENE_MIDPOINTS,
  loadStage: () => import('./stage/RobotStage').then((m) => m.Stage),
  mountLabels(root, mobile) {
    const bracket = createBracket(root, 'mug', BEATS.classify, (w) => (w as RobotStage).studio.mugBox)
    const labels = createLabels(root, boardLabels({ ...BEATS, resultIn: [0.886, 0.891] }), mobile)
    return (p, w) => {
      bracket(p, w)
      labels(p, w)
    }
  },
}
