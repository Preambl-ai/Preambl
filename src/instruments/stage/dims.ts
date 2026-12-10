/**
 * The bench, in metres, in world space. The FPGA's die is at the origin with the board lying
 * flat (the board frame is the world frame), so the camera can orbit that one point from the
 * whole bench down to the gates. The beam runs along +x, behind the instrument box.
 */

/** Top of the bench: the instrument box, the source and the detector all stand on it. */
export const BENCH_Y = -0.038

/** The instrument box round the board: x half-width, z extent, wall top, inner floor. */
export const BOX = { x: 0.13, z0: -0.134, z1: 0.1, top: 0.006, wall: 0.007, floor: -0.03 }

/** The beam axis: parallel to x at this height and depth. */
export const BEAM = { y: 0.17, z: -0.92 }

/** The particle source: a long body along the beam, its muzzle facing the detector. */
export const SOURCE = { back: -2.76, nozzle: -1.88, muzzle: -1.64, r: 0.17 }
/** The bore the particle is driven down, and the rings that drive it. */
export const BORE = { r: 0.05, x0: -2.745 }
export const RINGS = Array.from({ length: 9 }, (_, i) => -2.5 + i * 0.1)
/** Where the particle waits at the start. */
export const START_X = -2.555

/** The detector: a scintillator crystal coupled to a photomultiplier tube, and the tube's base. */
export const CRYSTAL = { x0: -0.66, x1: -0.55, r: 0.052 }
export const IMPACT_X = -0.628
export const PMT = { x0: -0.55, x1: -0.3, r: 0.047, glass: 0.038 }
export const BASE = { x1: -0.245, r: 0.042 }
/** Dynode stages inside the tube, from the photocathode to the anode: x and y (beam frame). */
export const DYNODES = Array.from({ length: 8 }, (_, i) => [-0.508 + i * 0.021, (i % 2 ? -1 : 1) * 0.011] as const)

/** The pulse display that rises out of the box: centre and size. */
export const SCOPE = { x: 0, y: 0.145, z: -0.04, w: 0.3, h: 0.165 }
