import { useId } from 'react'
import { cn } from '@/lib/utils'

export type BrandLogoSize = 'sm' | 'md' | 'lg' | 'xl'

interface BrandMarkProps {
  className?: string
  showHalo?: boolean
}

const MARK_SIZE: Record<BrandLogoSize, string> = {
  sm: 'w-7 h-7',
  md: 'w-8 h-8',
  lg: 'w-11 h-11',
  xl: 'w-16 h-16',
}

const WORDMARK_SIZE: Record<BrandLogoSize, string> = {
  sm: 'text-base',
  md: 'text-lg',
  lg: 'text-2xl',
  xl: 'text-3xl',
}

/**
 * Segmented tactical crimson crosshair / target reticle with optional subtle
 * deep radar-emerald radial halo. Matches the AImHighAI.io brand mark.
 */
export function BrandMark({ className, showHalo = true }: BrandMarkProps) {
  const haloId = useId()

  return (
    <svg
      viewBox="0 0 128 128"
      fill="none"
      aria-hidden="true"
      className={cn('shrink-0', className)}
    >
      {showHalo && (
        <defs>
          <radialGradient id={haloId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#10B981" stopOpacity="0.28" />
            <stop offset="55%" stopColor="#064E3B" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#07080A" stopOpacity="0" />
          </radialGradient>
        </defs>
      )}
      {showHalo && <circle cx="64" cy="64" r="60" fill={`url(#${haloId})`} />}
      {/* Outer segmented crimson ring */}
      <g stroke="#DC2626" strokeWidth="6.5" strokeLinecap="butt">
        <path d="M 73 21 A 44 44 0 0 1 107 55" />
        <path d="M 107 73 A 44 44 0 0 1 73 107" />
        <path d="M 55 107 A 44 44 0 0 1 21 73" />
        <path d="M 21 55 A 44 44 0 0 1 55 21" />
      </g>
      {/* Middle segmented crimson ring */}
      <g stroke="#B91C1C" strokeWidth="3.2" strokeLinecap="butt">
        <path d="M 72 34 A 31 31 0 0 1 94 56" />
        <path d="M 94 72 A 31 31 0 0 1 72 94" />
        <path d="M 56 94 A 31 31 0 0 1 34 72" />
        <path d="M 34 56 A 31 31 0 0 1 56 34" />
      </g>
      {/* Inner reticle circle */}
      <circle cx="64" cy="64" r="15" stroke="#DC2626" strokeWidth="3.2" />
      {/* 4 cardinal crosshair ticks */}
      <g stroke="#DC2626" strokeWidth="5.5" strokeLinecap="butt">
        <line x1="64" y1="10" x2="64" y2="41" />
        <line x1="64" y1="87" x2="64" y2="118" />
        <line x1="10" y1="64" x2="41" y2="64" />
        <line x1="87" y1="64" x2="118" y2="64" />
      </g>
      {/* Inner cardinal ticks */}
      <g stroke="#DC2626" strokeWidth="3" strokeLinecap="butt">
        <line x1="64" y1="45" x2="64" y2="54" />
        <line x1="64" y1="74" x2="64" y2="83" />
        <line x1="45" y1="64" x2="54" y2="64" />
        <line x1="74" y1="64" x2="83" y2="64" />
      </g>
      {/* Center target dot */}
      <circle cx="64" cy="64" r="4.5" fill="#DC2626" />
    </svg>
  )
}

interface BrandLogoProps {
  size?: BrandLogoSize
  showWordmark?: boolean
  showHalo?: boolean
  className?: string
  markClassName?: string
}

export function BrandLogo({
  size = 'md',
  showWordmark = true,
  showHalo = true,
  className,
  markClassName,
}: BrandLogoProps) {
  return (
    <span className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <BrandMark
        showHalo={showHalo}
        className={cn(MARK_SIZE[size], markClassName)}
      />
      {showWordmark && (
        <span
          className={cn(
            'font-bold tracking-tight leading-none',
            WORDMARK_SIZE[size]
          )}
          style={{ fontFamily: 'var(--font-display, "Space Grotesk", "DM Sans", sans-serif)' }}
        >
          <span className="text-white">AImHigh</span>
          <span className="text-[#DC2626]">AI.io</span>
        </span>
      )}
    </span>
  )
}
