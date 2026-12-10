import { usePrefersReducedMotion } from '@/lib/hooks'
import RoboticsScene from '@/robotics/RoboticsScene'
import RoboticsStatic from '@/robotics/RoboticsStatic'

/** Applications / Robotics: the robot story, scroll-driven (or as stills with reduced motion). */
export default function Robotics() {
  const reduced = usePrefersReducedMotion()
  return <main className="robotics">{reduced ? <RoboticsStatic withStills /> : <RoboticsScene />}</main>
}
