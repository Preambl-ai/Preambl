import type { Engine, StageClass } from './stage/Engine'

export interface CopyBlock {
  id: string
  /** [fade in start, fade in end, fade out start, fade out end] */
  win: [number, number, number, number]
  tag?: string
  title?: string
  lines: string[]
}

/**
 * Everything a scroll story page needs: its copy and pacing, its 3D stage (loaded on demand)
 * and its labels. Scroll progress runs 0..1 and every moving part is a pure function of it.
 */
export interface StoryConfig {
  /** accessible name of the story section */
  label: string
  /** Copy blocks in order. Windows never overlap, so only one block is ever on screen. */
  copy: CopyBlock[]
  /** Progress rail: one bar per step of the story, lit as it is passed. */
  railSteps: number[]
  /** Total scroll length of the pinned scene, in viewport heights. */
  scrollVh: number
  scrollVhMobile: number
  /** the scene fades into the page background over this window */
  fadeOut: readonly [number, number]
  /** Scenes and a settled point in each, for the reduced-motion stills. */
  scenes: readonly { id: string; start: number; end: number }[]
  midpoints: number[]
  loadStage: () => Promise<StageClass>
  /** Builds the label layer inside `root` and returns its per-frame updater. */
  mountLabels: (root: HTMLElement, mobile: () => boolean) => (p: number, w: Engine) => void
}
