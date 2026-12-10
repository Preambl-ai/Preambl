import type { Key } from '@/story/stage/rig'

/** Focus points, in world space. The die (and the end of every move) is the origin. */
const F_BODY: [number, number, number] = [0, -0.42, -0.05]
// between the robot's head and the mug it looks at
const F_LOOK: [number, number, number] = [-0.42, -0.1, 0.3]
const F_DIE: [number, number, number] = [0, 0, 0]

/**
 * polar is measured from straight up (90 = level), azimuth from the robot's front (+z),
 * positive toward the robot's left (+x). The board stands upright, so the die faces the
 * camera at polar 90, azimuth 0.
 */
export function robotKeys(): Key[] {
  return [
    // the whole robot, drifting slowly while the intro is up
    { p: 0.0, dist: 4.7, polar: 82, az: 30, f: F_BODY, bokeh: 0.8, range: 0.6 },
    { p: 0.092, dist: 4.45, polar: 82, az: 22, f: F_BODY, bokeh: 0.8, range: 0.6 },
    // round to its right side as it turns to look at the mug
    { p: 0.196, dist: 2.15, polar: 78, az: -30, f: F_LOOK, bokeh: 1.4, range: 0.35 },
    { p: 0.26, dist: 2.0, polar: 78, az: -24, f: F_LOOK, bokeh: 1.4, range: 0.35 },
    // in to the chest as the plate swings open (it opens away from the camera, to the robot's left)
    { p: 0.352, dist: 0.52, polar: 72, az: -16, f: F_DIE, bokeh: 2.0, range: 0.3 },
    { p: 0.422, dist: 0.44, polar: 68, az: -14, f: F_DIE, bokeh: 2.0, range: 0.3 },
    // the board: memory either side of the processor
    { p: 0.478, dist: 0.26, polar: 62, az: -18, f: F_DIE, bokeh: 2.4, range: 0.22 },
    { p: 0.58, dist: 0.23, polar: 58, az: -24, f: F_DIE, bokeh: 2.4, range: 0.22 },
    // the chip, cover by cover, down to the die
    { p: 0.684, dist: 0.062, polar: 60, az: -6, f: F_DIE, bokeh: 1.8, range: 0.28 },
    { p: 0.742, dist: 0.053, polar: 63, az: 0, f: F_DIE, bokeh: 1.6, range: 0.3 },
    // the dive: across the die into one tile of the compute array
    { p: 0.776, dist: 0.0024, polar: 79, az: -8, f: F_DIE, bokeh: 0.5, range: 0.6 },
    // down through the wiring to the cells
    { p: 0.806, dist: 0.00072, polar: 86.5, az: -4, f: F_DIE, bokeh: 0, range: 1 },
    // square on to the gates
    { p: 0.828, dist: 0.00054, polar: 88, az: 0, f: F_DIE, bokeh: 0, range: 1 },
    { p: 0.9, dist: 0.0005, polar: 88.4, az: 0, f: F_DIE, bokeh: 0, range: 1 },
    // a slow pull back while the signal keeps running through the gates
    { p: 1.0, dist: 0.0006, polar: 88.6, az: 0, f: F_DIE, bokeh: 0, range: 1 },
  ]
}
