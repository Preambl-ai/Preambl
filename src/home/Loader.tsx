import { useEffect, useRef, useState } from 'react'
import { RAIL_BITS } from './timeline'

/**
 * Eight bars step in one at a time, like a signal arriving, and settle into the logo (1010 0101).
 * Once all eight are in and the scene is ready, the loader fades into the hall.
 */
export default function Loader({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const [count, setCount] = useState(0)
  const [leaving, setLeaving] = useState(false)
  const done = useRef(onDone)
  done.current = onDone

  useEffect(() => {
    if (count >= 8) return
    const id = window.setTimeout(() => setCount((c) => c + 1), count === 0 ? 120 : 95)
    return () => window.clearTimeout(id)
  }, [count])

  useEffect(() => {
    if (!ready || count < 8) return
    const a = window.setTimeout(() => setLeaving(true), 220)
    const b = window.setTimeout(() => done.current(), 220 + 700)
    return () => {
      window.clearTimeout(a)
      window.clearTimeout(b)
    }
  }, [ready, count])

  return (
    <div className={`hs-loader ${leaving ? 'is-leaving' : ''}`} role="status" aria-live="polite" aria-busy={!ready}>
      <span className="sr-only">Loading</span>
      <div className="hs-loader__bars" aria-hidden>
        {RAIL_BITS.map((bit, i) => (
          <span key={i} className={`hs-loader__bar ${i < count ? 'is-in' : ''} ${bit ? 'is-one' : ''}`} />
        ))}
      </div>
    </div>
  )
}
