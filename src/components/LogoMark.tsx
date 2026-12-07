/** The Preambl mark: eight bars reading 1010 0101, drawn from the logo artwork's proportions. */
const W = 684.46
const BAR = 56.7
const TALL = 280.27
const SHORT = 115.83
const BITS = [1, 0, 1, 0, 0, 1, 0, 1]
const left = (i: number) => (i < 4 ? i * 85.05 : 372.61 + (i - 4) * 85.05)

export default function LogoMark({ className = '', title }: { className?: string; title?: string }) {
  return (
    <svg className={className} viewBox={`0 0 ${W} ${TALL}`} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      {BITS.map((b, i) => {
        const h = b ? TALL : SHORT
        return <rect key={i} x={left(i)} y={TALL - h} width={BAR} height={h} fill="currentColor" />
      })}
    </svg>
  )
}
