import type { Key } from '@/story/stage/rig'

/** Focus points, in world space. The die (and the end of every move) is the origin. */
const F_DRONE: [number, number, number] = [0, -0.02, -0.03]
// below and ahead of the drone, between it and the vehicle on the road
const F_LOOK: [number, number, number] = [0.4, -2.6, -3.6]
const F_DIE: [number, number, number] = [0, 0, 0]

/**
 * polar is measured from straight up (90 = level), azimuth from behind the drone (+z),
 * positive toward its right (+x). The board lies flat, so the die faces the camera at polar 0;
 * near there the azimuth stays at 0, so the board never rolls on screen.
 */
export function droneKeys(): Key[] {
  return [
    // chasing the drone from behind and above, the road running away to the horizon
    { p: 0.0, dist: 3.6, polar: 82, az: 20, f: F_DRONE, bokeh: 0, range: 1 },
    { p: 0.092, dist: 3.3, polar: 80, az: 10, f: F_DRONE, bokeh: 0, range: 1 },
    // over its left shoulder, looking down past it to the vehicle it is following
    { p: 0.196, dist: 8, polar: 50, az: -22, f: F_LOOK, bokeh: 0, range: 1 },
    { p: 0.26, dist: 7.6, polar: 49, az: -18, f: F_LOOK, bokeh: 0, range: 1 },
    // up over the drone as it slows to a hover and the canopy dissolves
    { p: 0.31, dist: 1.5, polar: 38, az: -12, f: F_DRONE, bokeh: 0.8, range: 0.7 },
    { p: 0.352, dist: 0.62, polar: 30, az: -10, f: F_DIE, bokeh: 1.6, range: 0.35 },
    { p: 0.422, dist: 0.5, polar: 28, az: -8, f: F_DIE, bokeh: 1.8, range: 0.3 },
    // the board: memory either side of the processor
    { p: 0.478, dist: 0.26, polar: 32, az: -12, f: F_DIE, bokeh: 2.4, range: 0.22 },
    { p: 0.58, dist: 0.23, polar: 34, az: -16, f: F_DIE, bokeh: 2.4, range: 0.22 },
    // the chip, cover by cover, down to the die
    { p: 0.684, dist: 0.062, polar: 30, az: -6, f: F_DIE, bokeh: 1.8, range: 0.28 },
    { p: 0.742, dist: 0.053, polar: 27, az: 0, f: F_DIE, bokeh: 1.6, range: 0.3 },
    // the dive: across the die into one tile of the compute array
    { p: 0.776, dist: 0.0024, polar: 11, az: 0, f: F_DIE, bokeh: 0.5, range: 0.6 },
    // down through the wiring to the cells
    { p: 0.806, dist: 0.00072, polar: 3.5, az: 0, f: F_DIE, bokeh: 0, range: 1 },
    // square on to the gates
    { p: 0.828, dist: 0.00054, polar: 2, az: 0, f: F_DIE, bokeh: 0, range: 1 },
    { p: 0.9, dist: 0.0005, polar: 1.6, az: 0, f: F_DIE, bokeh: 0, range: 1 },
    // a slow pull back while the signal keeps running through the gates
    { p: 1.0, dist: 0.0006, polar: 1.4, az: 0, f: F_DIE, bokeh: 0, range: 1 },
  ]
}
