import type { CopyBlock } from '@/story/types'

/**
 * The master timeline for the drones page. Scroll progress runs 0..1 and every moving part
 * (camera, drone, canopy, chip, gates, copy, labels, rail) is a pure function of it, so
 * scrubbing in either direction lands on the same frame. Only the ground keeps moving with
 * time while the drone is flying, so the flight never freezes.
 *
 * From the canopy onward the story is the same dive as the robot's, on the same beats.
 */

/** Total scroll length of the pinned scene, in viewport heights. */
export const SCROLL_VH = 1200
export const SCROLL_VH_MOBILE = 1000

export const SCENES = [
  { id: 'flight', start: 0.0, end: 0.12 },
  { id: 'tracking', start: 0.12, end: 0.26 },
  { id: 'inside', start: 0.26, end: 0.42 },
  { id: 'weights', start: 0.42, end: 0.58 },
  { id: 'chip', start: 0.58, end: 0.74 },
  { id: 'gates', start: 0.74, end: 0.9 },
  { id: 'payoff', start: 0.9, end: 1.0 },
] as const

/** A point in each scene where the camera is drifting and the copy is up (stills and screenshots). */
export const SCENE_MIDPOINTS = [0.03, 0.21, 0.395, 0.5, 0.71, 0.845, 0.945]

/** Copy blocks, in order. Windows never overlap, so only one block is ever on screen. */
export const COPY: CopyBlock[] = [
  {
    id: 'intro',
    win: [-1, -1, 0.05, 0.08],
    tag: 'Applications · Drones',
    title: 'Drones',
    lines: ['Where a Preambl chip fits inside a drone, and what it changes.'],
  },
  {
    id: 'inference',
    win: [0.19, 0.198, 0.219, 0.225],
    lines: [
      'When a drone looks at the ground and works out what it sees, a model runs on a chip inside it. That step is called inference.',
    ],
  },
  {
    id: 'cost',
    win: [0.229, 0.236, 0.253, 0.259],
    lines: ['A drone runs inference for the whole flight, on the same battery that keeps it in the air.'],
  },
  {
    id: 'memory',
    win: [0.372, 0.38, 0.41, 0.418],
    lines: ['Inside the drone, the model is stored in memory as a very large set of numbers.'],
  },
  {
    id: 'weights',
    win: [0.476, 0.484, 0.515, 0.521],
    lines: [
      'Those numbers are called weights. They are what a model learns during training, and once training is finished they stay fixed.',
    ],
  },
  {
    id: 'fetch',
    win: [0.527, 0.534, 0.569, 0.577],
    lines: [
      'To produce an answer, the processor reads them from memory over and over again. On most hardware, moving the weights costs more time and power than doing the math.',
    ],
  },
  {
    id: 'built-in',
    win: [0.684, 0.692, 0.728, 0.736],
    lines: ['Preambl builds the weights into the chip itself.'],
  },
  {
    id: 'circuit',
    win: [0.83, 0.838, 0.852, 0.858],
    lines: ['On a Preambl chip, each weight is part of the circuit.'],
  },
  {
    id: 'no-load',
    win: [0.862, 0.869, 0.894, 0.9],
    lines: [
      'Nothing has to be loaded before the chip can compute. The input signal passes through the gates and the result comes out the other side.',
    ],
  },
  {
    id: 'payoff',
    win: [0.928, 0.935, 0.956, 0.962],
    lines: ['For a drone, no weights to fetch means less waiting and less of the battery spent on each inference.'],
  },
  {
    id: 'fpga',
    win: [0.966, 0.973, 2, 2],
    lines: ['We are starting with image classification, built and tested on FPGA.'],
  },
]

/** Progress rail: eight bars, one per step of the story; the "1" bars grow tall (1010 0101). */
export const RAIL_STEPS = [0.0, 0.14, 0.3, 0.46, 0.62, 0.78, 0.92, 0.985]

/** Story beats (all scroll-driven). Long and overlapping, so nothing ever pops. */
export const BEATS = {
  // the flight: the vehicle on the road ahead comes closer as the drone catches up
  approach: [0.0, 0.19] as const,
  look: [0.11, 0.18] as const, // the gimbal camera tilts down to the vehicle
  classify: [0.176, 0.188, 0.252, 0.262] as const, // the vehicle is recognised: view cone, bracket and label
  lookBack: [0.27, 0.33] as const, // the gimbal levels again
  brake: [0.252, 0.316] as const, // the drone slows to a hover and levels out
  // the canopy turns to a hologram, lifts, and a scan line dissolves it from nose to tail
  canopy: [0.292, 0.31] as const,
  canopyLift: [0.302, 0.35] as const,
  dissolve: [0.312, 0.352] as const,
  partLabels: [0.374, 0.382, 0.41, 0.418] as const,
  streams: [0.43, 0.47, 0.6, 0.64] as const, // weights flow from memory to the processor
  streamLabel: [0.484, 0.492, 0.568, 0.576] as const,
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
