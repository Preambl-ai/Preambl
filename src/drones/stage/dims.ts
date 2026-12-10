/**
 * The drone and its world, in metres. The drone is built around the compute module's board
 * frame: the processor die's top surface is the drone's origin, the board lies flat (die facing
 * +y) and the nose points to -z. While it flies the drone stays at the world origin and the
 * ground moves under it.
 */

/** Height of the drone above the road. */
export const ALT = 18
/** The drone flies this far across from the road's centre line (negative is to the left). */
export const LANE = -1.2
/** Half the road's width. */
export const ROAD = { half: 3.3 }
/** Trees repeat along the road every SPAN metres. */
export const SPAN = 560
/** Cruising speed along the road, metres per second. */
export const SPEED = 13

/**
 * The body: a pebble-shaped shell, nose at -z. The canopy (on top) and the hull (below) meet
 * at the rim; the module sits in the hull just under the rim.
 */
export const BODY = { front: -0.27, rear: 0.24, halfW: 0.142, rim: 0.008, dome: 0.054, belly: 0.06 }
/** Motor centres (x, z), front pair first. */
export const MOTORS = [
  [-0.37, -0.29],
  [0.37, -0.29],
  [-0.38, 0.31],
  [0.38, 0.31],
] as const
/** Height of the nacelles' centres, and the propeller radius. */
export const NACELLE_Y = -0.004
export const PROP_R = 0.17
