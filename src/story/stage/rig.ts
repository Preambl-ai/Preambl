import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import { clamp01, lerp, monotone } from './math'

/**
 * The camera is an orbit around a focus point: distance, polar angle (0 = looking straight
 * down, 90 = level), azimuth (0 = from +z, positive toward +x), plus a lens shift that lifts the
 * subject above the copy. Each story supplies its own keys.
 * Distance is interpolated in log space, so every halving of scale takes the same scroll.
 * Each channel is a monotone cubic through the keys: holds stay held and moves never overshoot.
 */
export interface Key {
  p: number
  dist: number
  polar: number
  az: number
  /** focus point */
  f: readonly [number, number, number]
  /** depth of field: blur strength, and the in-focus range as a fraction of the distance */
  bokeh: number
  range: number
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

  constructor(k: Key[]) {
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
