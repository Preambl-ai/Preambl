import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import './Button.css'

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'ghost'
  size?: 'sm' | 'md'
  to?: string
  href?: string
  /** Trailing glyph; defaults to a chevron. */
  icon?: ReactNode
  children: ReactNode
}

export default function Button({ variant = 'primary', size = 'md', to, href, icon = '›', children, className = '', ...rest }: Props) {
  const cls = `btn btn--${variant} btn--${size} ${className}`
  const inner = (
    <>
      <span className="btn__label">{children}</span>
      {icon ? (
        <span className="btn__icon" aria-hidden>
          {icon}
        </span>
      ) : null}
    </>
  )
  if (to)
    return (
      <Link to={to} className={cls}>
        {inner}
      </Link>
    )
  if (href)
    return (
      <a href={href} className={cls}>
        {inner}
      </a>
    )
  return (
    <button type="button" className={cls} {...rest}>
      {inner}
    </button>
  )
}
