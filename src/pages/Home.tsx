import { usePrefersReducedMotion } from '@/lib/hooks'
import HomeScene from '@/home/HomeScene'
import HomeStatic from '@/home/HomeStatic'

/** The whole homepage is one scroll-driven scene; reduced motion gets the same story as stills. */
export default function Home() {
  const reduced = usePrefersReducedMotion()
  return <main>{reduced ? <HomeStatic withStills /> : <HomeScene />}</main>
}
