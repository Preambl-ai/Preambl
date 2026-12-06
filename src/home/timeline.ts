/**
 * The master timeline for the home page. Scroll progress runs 0..1 and every moving part
 * (camera, robot, chest plate, chip, gates, copy, labels, rail) is a pure function of it, so
 * scrubbing in either direction lands on exactly the same frame.
 *
 * Pacing rule: the camera never stops, it slows to a drift. Copy appears during a drift
 * and is gone before the next big move.
 */
export { clamp01, lerp, smoothstep, smootherstep, windowed } from './stage/math'

/** Total scroll length of the pinned scene, in viewport heights. */
export const SCROLL_VH = 1200
export const SCROLL_VH_MOBILE = 1000

export const SCENES = [
  { id: 'robot', start: 0.0, end: 0.12 },
  { id: 'looks', start: 0.12, end: 0.26 },
  { id: 'chest', start: 0.26, end: 0.42 },
  { id: 'weights', start: 0.42, end: 0.58 },
  { id: 'chip', start: 0.58, end: 0.74 },
  { id: 'gates', start: 0.74, end: 0.9 },
  { id: 'payoff', start: 0.9, end: 1.0 },
] as const

/** A point in each scene where the camera is drifting and the copy is up (stills and screenshots). */
export const SCENE_MIDPOINTS = [0.03, 0.21, 0.395, 0.5, 0.71, 0.845, 0.945]

export interface CopyBlock {
  id: string
  /** [fade in start, fade in end, fade out start, fade out end] */
  win: [number, number, number, number]
  title?: string
  lines: string[]
}

/** Copy blocks, in order. Windows never overlap, so only one block is ever on screen. */
export const COPY: CopyBlock[] = [
  {
    id: 'intro',
    win: [-1, -1, 0.05, 0.08],
    title: 'Preambl',
    lines: ['Hardware for fast, efficient AI inference.'],
  },
  {
    id: 'inference',
    win: [0.19, 0.198, 0.219, 0.225],
    lines: [
      'When a robot looks at something and works out what it is, a model runs on a chip inside it. That step is called inference.',
    ],
  },
  {
    id: 'cost',
    win: [0.229, 0.236, 0.253, 0.259],
    lines: [
      'A robot runs inference the whole time it is working, on the battery it carries.',
    ],
  },
  {
    id: 'memory',
    win: [0.372, 0.38, 0.41, 0.418],
    lines: ['Inside the robot, the model is stored in memory as a very large set of numbers.'],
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
    lines: ['No weights to fetch means less waiting and less energy for each inference.'],
  },
  {
    id: 'fpga',
    win: [0.966, 0.973, 2, 2],
    lines: ['We are starting with image classification, built and tested on FPGA.'],
  },
]

/** Where the "Technology" nav link lands: the first block that explains inference. */
export const TECHNOLOGY_ANCHOR = 0.205

/**
 * Progress rail: eight bars, one per step of the story. Each lights up as it is
 * passed, and the "1" bars grow tall, so the rail reads 1010 0101 at the end.
 */
export const RAIL_BITS = [1, 0, 1, 0, 0, 1, 0, 1] as const
export const RAIL_STEPS = [0.0, 0.14, 0.3, 0.46, 0.62, 0.78, 0.92, 0.985]

/** Story beats (all scroll-driven). Long and overlapping, so nothing ever pops. */
export const BEATS = {
  look: [0.11, 0.18] as const, // the robot turns its head to the mug
  classify: [0.176, 0.188, 0.252, 0.262] as const, // the mug is recognised: bracket and label
  lookBack: [0.27, 0.33] as const, // the head turns forward again
  plate: [0.272, 0.345] as const, // the chest plate swings open
  partLabels: [0.374, 0.382, 0.41, 0.418] as const,
  streams: [0.43, 0.47, 0.6, 0.64] as const, // weights flow from memory to the processor
  streamLabel: [0.484, 0.492, 0.568, 0.576] as const,
  heatsinkOff: [0.586, 0.628] as const,
  lidOff: [0.632, 0.666] as const,
  dieLabel: [0.69, 0.698, 0.728, 0.736] as const,
  // the dive into the die: the wiring over the cells arrives in 3D, separates, and is lifted
  // away a layer at a time; then the cells rise
  stack: [0.784, 0.789] as const,
  clear: [0.787, 0.79] as const,
  explode: [0.789, 0.797] as const,
  peel: [
    [0.795, 0.803],
    [0.799, 0.807],
    [0.803, 0.811],
  ] as const,
  rise: [0.807, 0.815] as const,
  schematic: [0.812, 0.828] as const, // the cells at the centre settle and the gates draw in
  gateLabels: [0.83, 0.838, 0.896, 0.904] as const,
  sweep: [0.838, 0.892] as const, // the input pulse runs through the gates
  compare: [0.9, 0.93] as const, // the conventional diagram comes in beside the gates
  fadeOut: [0.972, 1.0] as const, // everything fades into the page background
}
