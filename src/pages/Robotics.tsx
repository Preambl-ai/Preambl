import { usePrefersReducedMotion } from '@/lib/hooks'
import StoryScene from '@/story/StoryScene'
import StoryStatic from '@/story/StoryStatic'
import { ROBOTICS } from '@/robotics/story'

/** Applications / Robotics: the robot story, scroll-driven (or as stills with reduced motion). */
export default function Robotics() {
  const reduced = usePrefersReducedMotion()
  return <main className="robotics">{reduced ? <StoryStatic story={ROBOTICS} withStills /> : <StoryScene story={ROBOTICS} />}</main>
}
