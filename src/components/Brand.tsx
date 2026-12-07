import { Link } from 'react-router-dom'
import LogoMark from './LogoMark'

/** Mark plus wordmark, linking home. */
export default function Brand({ className = '' }: { className?: string }) {
  return (
    <Link to="/" className={`brand ${className}`} aria-label="Preambl home">
      <LogoMark className="brand__mark" />
      <img src="/wordmark.svg" alt="" className="brand__word" width="98" height="20" />
    </Link>
  )
}
