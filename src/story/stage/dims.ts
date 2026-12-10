/**
 * Real-world dimensions of the compute module and the chip, in metres, in the board frame:
 * board surface in xz, the die facing +y, and the centre of the processor die's top surface at
 * the origin. Each story places this frame inside its machine with the die at the world origin,
 * so the camera can orbit that one point from the whole machine down to the gates, and the
 * smallest parts get full floating-point precision.
 */

/** Silicon die, top surface at y = 0 (board frame). */
export const DIE = { w: 0.022, d: 0.022, t: 0.0008 }

/** Processor package, soldered to the board. */
export const PKG = {
  substrate: 0.045, // square substrate
  substrateT: 0.0018,
  lid: 0.036, // heat spreader, covers the die
  lidT: 0.003, // height of the lid above the die top
  balls: 0.0006, // solder ball gap under the substrate
}
/** Top of the circuit board (board frame y). */
export const BOARD_Y = -(DIE.t + PKG.substrateT + PKG.balls)
/** The compute board: w across, d along board z. */
export const BOARD = { w: 0.19, d: 0.17, t: 0.0016, z: -0.012 }
/** Memory packages either side of the processor, in board coordinates. */
export const MEM = (() => {
  const out: { x: number; z: number }[] = []
  for (const side of [-1, 1]) for (const z of [-0.0085, 0.0085]) out.push({ x: side * 0.046, z })
  return out
})()
export const MEM_SIZE = { w: 0.014, d: 0.012, t: 0.0011 }
/** The battery pack, beside the board at +z. */
export const BATTERY = { w: 0.2, d: 0.062, t: 0.024, z: 0.118 }

/** One schematic unit. The gate drawing spans 2.2 x 1.4 units on the die surface. */
export const U = 0.00012
export const SCHEM = { w: 2.2, h: 1.4, y: 0.000002 }
/** Where the conventional memory/processor diagram sits beside the gates, in drawing units (x right, y up on screen). */
export const COMPARE_AT = { landscape: [-2.55, 0] as const, portrait: [0, 1.75] as const }
