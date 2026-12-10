import type { Key } from '@/story/stage/rig'
import { BEAM, IMPACT_X, SCOPE, START_X } from './dims'

const onBeam = (x: number): [number, number, number] => [x, BEAM.y, BEAM.z]
const F_CRYSTAL = onBeam(-0.52)
const F_TUBE = onBeam(-0.43)
const F_CABLE: [number, number, number] = [-0.22, 0.04, -0.46]
const F_BOX: [number, number, number] = [0, 0.09, -0.08]
const F_SCOPE: [number, number, number] = [SCOPE.x, SCOPE.y - 0.006, SCOPE.z]
const F_FALL: [number, number, number] = [0, 0.05, -0.03]
const F_DIE: [number, number, number] = [0, 0, 0]

/**
 * polar is measured from straight up (90 = level), azimuth from in front of the box (+z),
 * positive toward +x. Until the impact the focus is the particle itself: the stage places the
 * particle wherever the camera is looking along the beam. The board lies flat, so the die faces
 * the camera at polar 0; near there the azimuth stays at 0 and the board never rolls on screen.
 */
export function instrumentKeys(portrait: boolean): Key[] {
  // a portrait screen steps the camera back to keep the width; inside the bore it must stay close
  const bore = portrait ? 0.62 : 1
  return [
    // inside the source, just behind the particle, looking down the bore
    { p: 0.0, dist: 0.06 * bore, polar: 83, az: -97, f: onBeam(START_X), bokeh: 0, range: 1 },
    { p: 0.025, dist: 0.06 * bore, polar: 83, az: -97, f: onBeam(START_X), bokeh: 0, range: 1 },
    // driven ring by ring down the bore
    { p: 0.1, dist: 0.07 * bore, polar: 82, az: -100, f: onBeam(-1.98), bokeh: 0, range: 1 },
    // out of the muzzle, then the camera swings out to its side
    { p: 0.118, dist: 0.08 * bore, polar: 82, az: -98, f: onBeam(-1.6), bokeh: 0, range: 1 },
    { p: 0.142, dist: 0.32, polar: 76, az: -55, f: onBeam(-1.42), bokeh: 0, range: 1 },
    // wide: the source, the beam, the detector and the box on the bench
    // (only the focus's x has to follow the particle, so this one frames the box as well)
    { p: 0.19, dist: 3.3, polar: 70, az: -20, f: [-1.12, 0.1, -0.55], bokeh: 0, range: 1 },
    { p: 0.215, dist: 1.5, polar: 74, az: -16, f: onBeam(-0.8), bokeh: 0, range: 1 },
    // the strike
    { p: 0.232, dist: 0.6, polar: 75, az: -10, f: onBeam(IMPACT_X), bokeh: 0, range: 1 },
    // the flash in the crystal, the cascade in the tube
    { p: 0.26, dist: 0.44, polar: 72, az: 2, f: F_CRYSTAL, bokeh: 0, range: 1 },
    { p: 0.296, dist: 0.38, polar: 70, az: 8, f: F_TUBE, bokeh: 0, range: 1 },
    // along the cable to the box
    { p: 0.33, dist: 1.55, polar: 60, az: 26, f: F_CABLE, bokeh: 0, range: 1 },
    { p: 0.362, dist: 0.95, polar: 72, az: 8, f: F_BOX, bokeh: 0, range: 1 },
    // square on to the display
    { p: 0.4, dist: 0.64, polar: 84, az: 0, f: F_SCOPE, bokeh: 0, range: 1 },
    { p: 0.514, dist: 0.6, polar: 84, az: 0, f: F_SCOPE, bokeh: 0, range: 1 },
    // the samples fall into the box
    { p: 0.555, dist: 0.62, polar: 64, az: -4, f: F_FALL, bokeh: 0, range: 1 },
    // the board, the FPGA under its cooler
    { p: 0.585, dist: 0.27, polar: 34, az: -10, f: F_DIE, bokeh: 1.6, range: 0.3 },
    { p: 0.63, dist: 0.2, polar: 32, az: -12, f: F_DIE, bokeh: 2.0, range: 0.25 },
    // the chip, cover by cover, down to the die
    { p: 0.684, dist: 0.062, polar: 30, az: -6, f: F_DIE, bokeh: 1.8, range: 0.28 },
    { p: 0.742, dist: 0.053, polar: 27, az: 0, f: F_DIE, bokeh: 1.6, range: 0.3 },
    // the dive: across the die into one tile of the compute array
    { p: 0.776, dist: 0.0024, polar: 11, az: 0, f: F_DIE, bokeh: 0.5, range: 0.6 },
    { p: 0.806, dist: 0.00072, polar: 3.5, az: 0, f: F_DIE, bokeh: 0, range: 1 },
    { p: 0.828, dist: 0.00054, polar: 2, az: 0, f: F_DIE, bokeh: 0, range: 1 },
    { p: 0.9, dist: 0.0005, polar: 1.6, az: 0, f: F_DIE, bokeh: 0, range: 1 },
    { p: 1.0, dist: 0.0006, polar: 1.4, az: 0, f: F_DIE, bokeh: 0, range: 1 },
  ]
}
