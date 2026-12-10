import { usePrefersReducedMotion } from '@/lib/hooks'
import StoryScene from '@/story/StoryScene'
import StoryStatic from '@/story/StoryStatic'
import { INSTRUMENTS } from '@/instruments/story'

/** Applications / Instruments: the particle-to-pulse story, scroll-driven (or as stills with reduced motion). */
export default function Instruments() {
  const reduced = usePrefersReducedMotion()
  return <main className="robotics">{reduced ? <StoryStatic story={INSTRUMENTS} withStills /> : <StoryScene story={INSTRUMENTS} />}</main>
}
