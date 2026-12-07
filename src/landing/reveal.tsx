import { Fragment, useEffect, type CSSProperties, type RefObject } from 'react'

/** Splits a heading into words that rise in one after another once it scrolls into view. */
export function Words({ text, delay = 0 }: { text: string; delay?: number }) {
  const words = text.split(' ')
  return (
    <span className="words" style={{ '--d': `${delay}s` } as CSSProperties}>
      {words.map((w, i) => (
        <Fragment key={i}>
          <span style={{ '--i': i } as CSSProperties}>{w}</span>
          {i < words.length - 1 ? ' ' : null}
        </Fragment>
      ))}
    </span>
  )
}

/** Adds `is-in` to every [data-reveal] and .words element under root the first time it is seen. */
export function useRevealAll(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current
    if (!el) return
    const items = el.querySelectorAll('[data-reveal], .words')
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (!e.isIntersecting) return
          e.target.classList.add('is-in')
          io.unobserve(e.target)
        }),
      { rootMargin: '0px 0px -10% 0px' },
    )
    items.forEach((i) => io.observe(i))
    return () => io.disconnect()
  }, [root])
}
