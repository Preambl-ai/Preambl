import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import { clamp01, lerp, monotone } from './math'
import { COMPARE_AT, U } from './dims'

/**
 * The camera is an orbit around a focus point: distance, polar angle (0 = straight down,
 * 90 = level), azimuth (0 = from the robot's front, +z), plus a lens shift that lifts the
 * subject above the copy.
 * Distance is interpolated in log space, so every halving of scale takes the same scroll.
 * Each channel is a monotone cubic through the keys: holds stay held and moves never overshoot.
 */
interface Key {
  p: number
  dist: number
  polar: number
  az: number
  /** focus point */
  f: [number, number, number]
  /** depth of field: blur strength, and the in-focus range as a fraction of the distance */
  bokeh: number
  range: number
}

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
function keys(portrait: boolean): Key[] {
  const cmp = portrait ? COMPARE_AT.portrait : COMPARE_AT.landscape
  // midway between the gates and the conventional diagram (drawing x, y are world x, y on the die)
  const F_CMP: [number, number, number] = [(cmp[0] / 2) * U, (cmp[1] / 2) * U, 0]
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
    // across to the comparison
    { p: 0.932, dist: 0.00078, polar: 88.4, az: 0, f: F_CMP, bokeh: 0, range: 1 },
    { p: 1.0, dist: 0.00078, polar: 88.4, az: 0, f: F_CMP, bokeh: 0, range: 1 },
  ]
}

export interface RigOut {
  focus: Vector3
  dist: number
  bokeh: number
  range: number
}

export class Rig {
  private ch: Record<string, (x: number) => number> = {}
  readonly out: RigOut = { focus: new Vector3(), dist: 1, bokeh: 0, range: 1 }
  private right = new Vector3()
  private fwd = new Vector3()
  private upv = new Vector3()
  private eye = new Vector3()

  constructor(portrait: boolean) {
    const k = keys(portrait)
    const ps = k.map((x) => x.p)
    const make = (f: (x: Key) => number) => monotone(ps, k.map(f))
    this.ch = {
      logd: make((x) => Math.log(x.dist)),
      polar: make((x) => x.polar),
      az: make((x) => x.az),
      fx: make((x) => x.f[0]),
      fy: make((x) => x.f[1]),
      fz: make((x) => x.f[2]),
      bokeh: make((x) => x.bokeh),
      range: make((x) => x.range),
    }
  }

  /**
   * Places the camera for progress p. `aspect` adapts the framing: portrait screens get a
   * slightly wider lens and step back just enough to keep the subject's width.
   * `drift` adds a slow idle orbit (radians) so the first frame is never still.
   */
  apply(camera: PerspectiveCamera, p: number, aspect: number, drift = 0) {
    const c = this.ch
    const o = this.out
    const portraitness = clamp01((1.3 - aspect) / (1.3 - 0.45))
    const fov = lerp(30, 40, portraitness)
    const hw = Math.tan(MathUtils.degToRad(fov / 2)) * aspect
    const hwRef = Math.tan(MathUtils.degToRad(15)) * 1.6
    const fit = Math.max(1, (0.8 * hwRef) / hw)

    o.dist = Math.exp(c.logd(p)) * fit
    o.focus.set(c.fx(p), c.fy(p), c.fz(p))
    o.bokeh = c.bokeh(p)
    o.range = c.range(p)
    const polar = MathUtils.degToRad(c.polar(p))
    const az = MathUtils.degToRad(c.az(p)) + drift

    // an explicit basis, stable even when looking straight down
    this.eye.set(Math.sin(polar) * Math.sin(az), Math.cos(polar), Math.sin(polar) * Math.cos(az))
    this.fwd.copy(this.eye).negate()
    this.right.set(Math.cos(az), 0, -Math.sin(az))
    this.upv.crossVectors(this.right, this.fwd).normalize()
    camera.position.copy(o.focus).addScaledVector(this.eye, o.dist)
    camera.up.copy(this.upv)
    camera.lookAt(o.focus)

    // depth range follows the scale, from metres down to micrometres
    camera.near = o.dist * 0.03
    camera.far = o.dist * 220
    camera.fov = fov
    camera.aspect = aspect
    camera.updateProjectionMatrix()
    // lens shift: lift the subject so the copy at the bottom never covers it
    const lift = lerp(0.07, 0.16, portraitness)
    camera.projectionMatrix.elements[9] -= lift
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    camera.updateMatrixWorld()
  }
}
