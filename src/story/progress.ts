/** Scroll progress of the story on screen, 0..1. The render loop reads `.value` every frame without re-rendering React. */
export const sceneProgress = {
  value: 0,
  set(v: number) {
    sceneProgress.value = v
  },
}
