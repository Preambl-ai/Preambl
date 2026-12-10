/**
 * Real-world dimensions, in metres. Everything nests around one point: the centre of the
 * processor die's top surface sits at the world origin. The camera always orbits that
 * point, so the dive from the whole robot down to the gates never has to change what it
 * looks at, and the smallest parts get full floating-point precision.
 *
 * Two frames are used. The robot is built in the world frame (y up, facing +z). The compute
 * module and the chip are built in a board frame (board surface in xz, die facing +y), which
 * the stage turns a quarter turn about x, so the board stands upright in the chest and the
 * die faces forward: board (x, y, z) -> world (x, -z, y).
 */

/** Silicon die, top surface at y = 0 (board frame). */
export const DIE = { w: 0.022, d: 0.022, t: 0.0008 }

/** Processor package, soldered to the board (no socket in a robot). */
export const PKG = {
  substrate: 0.045, // square substrate
  substrateT: 0.0018,
  lid: 0.036, // heat spreader, covers the die
  lidT: 0.003, // height of the lid above the die top
  balls: 0.0006, // solder ball gap under the substrate
}
/** Top of the circuit board (board frame y). */
export const BOARD_Y = -(DIE.t + PKG.substrateT + PKG.balls)
/** The compute board: w across, d from top to bottom of the chest (board z runs down the robot). */
export const BOARD = { w: 0.19, d: 0.17, t: 0.0016, z: -0.012 }
/** Memory packages either side of the processor, in board coordinates. */
export const MEM = (() => {
  const out: { x: number; z: number }[] = []
  for (const side of [-1, 1]) for (const z of [-0.0085, 0.0085]) out.push({ x: side * 0.046, z })
  return out
})()
export const MEM_SIZE = { w: 0.014, d: 0.012, t: 0.0011 }
/** The battery pack, below the board. */
export const BATTERY = { w: 0.2, d: 0.062, t: 0.024, z: 0.118 }

/** The robot, in world coordinates (y up, facing +z). The chest cavity holds the board. */
export const FLOOR_Y = -1.32
export const CHEST = {
  w: 0.38, // across the shoulders' line
  top: 0.2,
  bottom: -0.26,
  back: -0.2,
  front: 0.046, // the frame around the opening
  /** the opening the chest plate covers */
  open: { x: 0.118, top: 0.104, bottom: -0.158 },
  liner: -0.028, // the dark back wall of the cavity
}
export const HEAD = { y: 0.375, z: -0.035, w: 0.2, h: 0.23, d: 0.22 }
/** Low round table to the robot's right (world -x), with a mug on it. */
export const TABLE = { x: -0.78, z: 0.66, h: 0.9, r: 0.22 }
export const MUG = { r: 0.041, h: 0.096 }

/** One schematic unit. The gate drawing spans 2.2 x 1.4 units on the die surface. */
export const U = 0.00012
export const SCHEM = { w: 2.2, h: 1.4, y: 0.000002 }
/** Where the conventional memory/processor diagram sits beside the gates, in drawing units (x right, y up on screen). */
export const COMPARE_AT = { landscape: [-2.55, 0] as const, portrait: [0, 1.75] as const }
