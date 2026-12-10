import { usePrefersReducedMotion } from '@/lib/hooks'
import StoryScene from '@/story/StoryScene'
import StoryStatic from '@/story/StoryStatic'
import { DRONES } from '@/drones/story'

/** Applications / Drones: the drone story, scroll-driven (or as stills with reduced motion). */
export default function Drones() {
  const reduced = usePrefersReducedMotion()
  return <main className="robotics">{reduced ? <StoryStatic story={DRONES} withStills /> : <StoryScene story={DRONES} />}</main>
}
