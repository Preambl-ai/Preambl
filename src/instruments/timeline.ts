import type { CopyBlock } from '@/story/types'

/**
 * The master timeline for the instruments page. Scroll progress runs 0..1 and every moving
 * part (the particle, the camera, the flash in the crystal, the pulse, the display, the chip,
 * the gates, the copy and labels) is a pure function of it, so scrubbing either way lands on
 * the same frame. The camera rides with the particle until it strikes the detector.
 *
 * From the FPGA's lid onward the story is the same dive as the robot's, on the same beats.
 */

/** Total scroll length of the pinned scene, in viewport heights. */
export const SCROLL_VH = 1200
export const SCROLL_VH_MOBILE = 1000

export const SCENES = [
  { id: 'source', start: 0.0, end: 0.1 },
  { id: 'flight', start: 0.1, end: 0.235 },
  { id: 'detector', start: 0.235, end: 0.36 },
  { id: 'signal', start: 0.36, end: 0.56 },
  { id: 'fpga', start: 0.56, end: 0.74 },
  { id: 'gates', start: 0.74, end: 0.9 },
  { id: 'payoff', start: 0.9, end: 1.0 },
] as const

/** A point in each scene where the camera is drifting and the copy is up (stills and screenshots). */
export const SCENE_MIDPOINTS = [0.03, 0.19, 0.29, 0.47, 0.71, 0.845, 0.945]

/** Copy blocks, in order. Windows never overlap, so only one block is ever on screen. */
export const COPY: CopyBlock[] = [
  {
    id: 'intro',
    win: [-1, -1, 0.05, 0.08],
    tag: 'Applications · Instruments',
    title: 'Instruments',
    lines: ['Hardware that helps a sensing instrument interpret its signals where they are captured.'],
  },
  {
    id: 'signals',
    win: [0.088, 0.095, 0.124, 0.131],
    lines: ['Sensors produce electrical signals. Turning those signals into useful information often takes more processing on a separate computer.'],
  },
  {
    id: 'detector',
    win: [0.166, 0.173, 0.206, 0.213],
    lines: ['A radiation detector produces a short electrical pulse when a particle interacts with its sensing material.'],
  },
  {
    id: 'light',
    win: [0.262, 0.269, 0.3, 0.307],
    lines: ['In this detector, the particle leaves a flash of light in a crystal. A photomultiplier tube turns the light into the electrical pulse.'],
  },
  {
    id: 'samples',
    win: [0.392, 0.399, 0.426, 0.433],
    lines: ['An electronic interface converts the pulse into digital samples.'],
  },
  {
    id: 'shape',
    win: [0.442, 0.449, 0.48, 0.487],
    lines: ['The shape of a pulse can reveal the event that produced it. Neutrons and gamma rays leave pulses of different shapes.'],
  },
  {
    id: 'classify',
    win: [0.49, 0.497, 0.526, 0.533],
    lines: ["Preambl's processing hardware examines the samples and classifies the event, inside the instrument."],
  },
  {
    id: 'fpga',
    win: [0.6, 0.607, 0.64, 0.647],
    lines: ['We plan to use FPGAs, reconfigurable chips that can perform dedicated calculations, to develop and adapt this processing.'],
  },
  {
    id: 'built-in',
    win: [0.684, 0.692, 0.728, 0.736],
    lines: ['The model that classifies each pulse is a set of learned numbers called weights. Preambl builds them into the circuit itself.'],
  },
  {
    id: 'circuit',
    win: [0.83, 0.838, 0.852, 0.858],
    lines: ['Each weight is part of the circuit.'],
  },
  {
    id: 'no-load',
    win: [0.862, 0.869, 0.894, 0.9],
    lines: ['Nothing has to be loaded before it can compute. The pulse samples pass through the gates and the classification comes out the other side.'],
  },
  {
    id: 'payoff',
    win: [0.928, 0.935, 0.956, 0.962],
    lines: ['The aim is an instrument that responds to important events within a predictable time, with less dependence on an external computer.'],
  },
  {
    id: 'focus',
    win: [0.966, 0.973, 2, 2],
    lines: ['We are starting with neutron and gamma discrimination in radiation instruments, telling the two apart by the shape of their pulses.'],
  },
]

/** Progress rail: eight bars, one per step of the story; the "1" bars grow tall (1010 0101). */
export const RAIL_STEPS = [0.0, 0.12, 0.235, 0.36, 0.5, 0.62, 0.78, 0.92]

const NEVER = [2, 2, 2, 2] as const

/** Story beats (all scroll-driven). Long and overlapping, so nothing ever pops. */
export const BEATS = {
  // the particle waits, charged, then is driven down the bore and across to the detector
  charge: [0.0, 0.03] as const,
  impact: 0.232,
  sourceLabels: [0.172, 0.18, 0.206, 0.214] as const,
  beamGuide: [0.14, 0.17, 0.228, 0.24] as const,
  // the flash in the crystal, the light reaching the tube, the cascade inside it
  flash: [0.232, 0.238, 0.25, 0.3] as const,
  photons: [0.234, 0.266] as const,
  cascade: [0.262, 0.306] as const,
  detectorLabels: [0.246, 0.254, 0.3, 0.308] as const,
  // the pulse runs down the cable to the box, and the display rises out of it
  cable: [0.3, 0.352] as const,
  scope: [0.344, 0.372, 0.556, 0.578] as const,
  trace: [0.362, 0.392] as const,
  samples: [0.398, 0.422] as const,
  gamma: [0.452, 0.472] as const,
  tail: [0.458, 0.48] as const,
  traceLabels: [0.376, 0.384, 0.43, 0.437] as const,
  shapeLabels: [0.456, 0.464, 0.487, 0.494] as const,
  classify: [0.488, 0.498, 0.526, 0.534] as const,
  // the samples pour down into the FPGA
  fall: [0.53, 0.585] as const,
  partLabels: [0.6, 0.608, 0.64, 0.648] as const,
  streams: NEVER,
  streamLabel: NEVER,
  heatsinkOff: [0.586, 0.628] as const,
  lidOff: [0.632, 0.666] as const,
  dieLabel: [0.69, 0.698, 0.728, 0.736] as const,
  // the dive into the die, exactly as in the robot story
  stack: [0.784, 0.789] as const,
  clear: [0.787, 0.79] as const,
  explode: [0.789, 0.797] as const,
  peel: [
    [0.795, 0.803],
    [0.799, 0.807],
    [0.803, 0.811],
  ] as const,
  rise: [0.807, 0.815] as const,
  schematic: [0.812, 0.828] as const,
  gateLabels: [0.83, 0.838, 0.896, 0.904] as const,
  sweep: [0.838, 0.892] as const,
  compare: [0.9, 0.93] as const,
  fadeOut: [0.972, 1.0] as const,
}
