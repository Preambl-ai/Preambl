/**
 * The robot, in world coordinates (metres, y up, facing +z). The stage turns the board frame a
 * quarter turn about x, so the board stands upright in the chest and the die faces forward:
 * board (x, y, z) -> world (x, -z, y).
 */
export const FLOOR_Y = -1.32
/** The chest cavity holds the board. */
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
