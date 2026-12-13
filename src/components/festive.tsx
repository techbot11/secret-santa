import { useMemo, type CSSProperties } from 'react'

/** Brand mark: a small gift tag with a gold eyelet. */
export function TagMark({ className = 'size-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path d="M4 9.5A3.5 3.5 0 0 1 7.5 6H20l8 10-8 10H7.5A3.5 3.5 0 0 1 4 22.5v-13Z" fill="#173F2F" />
      <circle cx="20.5" cy="16" r="2.6" fill="#FAF6EE" stroke="#B8913A" strokeWidth="1.4" />
      <path d="M9 13h6M9 17h4" stroke="#FAF6EE" strokeWidth="1.6" strokeLinecap="round" opacity=".55" />
    </svg>
  )
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2 whitespace-nowrap sm:gap-2.5">
      <TagMark className="size-6 sm:size-7" />
      <span className="font-display text-[1.15rem] leading-none text-pine-800 sm:text-[1.3rem]">Secret Santa</span>
    </span>
  )
}

/**
 * The gift tag: the product's signature element. Hangs on a gold string from its eyelet.
 * Text is HTML (real fonts, accessible); the shape is SVG at a fixed aspect ratio.
 */
export function GiftTag({
  to,
  from = 'Your Secret Santa',
  sway = false,
  className = '',
  style,
}: {
  to: string
  from?: string
  sway?: boolean
  className?: string
  style?: CSSProperties
}) {
  return (
    <div className={`@container relative aspect-[360/200] w-full ${className}`} style={style}>
      <div className={`absolute inset-0 ${sway ? 'animate-sway' : ''}`} style={sway ? undefined : { transform: 'rotate(-4deg)' }}>
        <svg viewBox="0 0 360 200" className="absolute inset-0 size-full overflow-visible drop-shadow-[0_18px_24px_rgba(23,63,47,0.14)]" aria-hidden="true">
          {/* string */}
          <path d="M318 100 C 340 60, 352 20, 380 -40" fill="none" stroke="#B8913A" strokeWidth="2.2" strokeLinecap="round" />
          {/* tag body */}
          <path d="M22 14 H 272 L 344 100 L 272 186 H 22 A 16 16 0 0 1 6 170 V 30 A 16 16 0 0 1 22 14 Z" fill="#FFFDF8" stroke="#E6DECD" strokeWidth="1.5" />
          {/* deckled inner rule */}
          <path d="M30 28 H 264 L 324 100 L 264 172 H 30" fill="none" stroke="#E6DECD" strokeWidth="1" strokeDasharray="2 5" />
          {/* eyelet */}
          <circle cx="306" cy="100" r="11" fill="#FAF6EE" stroke="#B8913A" strokeWidth="3" />
        </svg>
        <div className="absolute left-[9%] right-[22%] top-[17%] flex h-[66%] flex-col justify-center">
          <p className="text-[3.6cqw] text-sage">To</p>
          <p className="truncate border-b border-dashed border-frost pb-[1.5cqw] font-display text-[7.2cqw] leading-tight text-pine-800">{to}</p>
          <p className="mt-[3cqw] text-[3.6cqw] text-sage">From</p>
          <p className="truncate font-display text-[4.8cqw] text-holly">{from}</p>
        </div>
      </div>
    </div>
  )
}

/** The gift box used by the reveal. `lid` animates off when opening. */
export function GiftBox({ state }: { state: 'closed' | 'opening' | 'open' }) {
  return (
    <svg viewBox="0 0 240 230" className={`w-full overflow-visible ${state === 'opening' ? 'animate-shake' : ''}`} aria-hidden="true">
      <ellipse cx="120" cy="222" rx="88" ry="7" fill="#173F2F" opacity=".08" />
      {/* box */}
      <rect x="40" y="104" width="160" height="114" rx="8" fill="#173F2F" />
      <rect x="40" y="104" width="160" height="16" fill="#10301F" />
      <rect x="110" y="104" width="20" height="114" fill="#B42A23" />
      <path d="M48 128v80" stroke="#FFFDF8" strokeOpacity=".07" strokeWidth="8" strokeLinecap="round" />
      {/* lid + bow */}
      <g className={state !== 'closed' ? 'animate-lid-off' : ''} style={{ animationDelay: state === 'opening' ? '0.45s' : undefined }}>
        <rect x="30" y="78" width="180" height="34" rx="8" fill="#1F5440" />
        <rect x="110" y="78" width="20" height="34" fill="#B42A23" />
        <path d="M120 78c-14-24-44-30-46-12-2 15 26 14 46 12Z" fill="#B42A23" />
        <path d="M120 78c14-24 44-30 46-12 2 15-26 14-46 12Z" fill="#B42A23" />
        <path d="M120 78c-9-14-26-19-28-10" fill="none" stroke="#9A211B" strokeWidth="2" strokeLinecap="round" />
        <path d="M120 78c9-14 26-19 28-10" fill="none" stroke="#9A211B" strokeWidth="2" strokeLinecap="round" />
        <circle cx="120" cy="78" r="8" fill="#9A211B" />
        <circle cx="168" cy="95" r="2" fill="#B8913A" />
        <circle cx="62" cy="91" r="1.6" fill="#B8913A" />
      </g>
    </svg>
  )
}

export function Sparkles({ count = 14 }: { count?: number }) {
  const bits = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const angle = (i / count) * Math.PI * 2
        const dist = 90 + (i % 3) * 30
        return {
          '--sx': `${Math.cos(angle) * dist}px`,
          '--sy': `${Math.sin(angle) * dist - 40}px`,
          animationDelay: `${(i % 4) * 40}ms`,
          background: i % 3 === 0 ? '#B42A23' : i % 3 === 1 ? '#B8913A' : '#1F5440',
        } as CSSProperties
      }),
    [count],
  )
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      {bits.map((style, i) => (
        <span key={i} className="sparkle" style={style} />
      ))}
    </div>
  )
}

/** Light snowfall confined to its container. Hidden for reduced motion. */
export function Snowfall({ count = 18, height = 560 }: { count?: number; height?: number }) {
  const flakes = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const size = 3 + ((i * 7) % 5)
        return {
          left: `${(i * 53) % 100}%`,
          width: size,
          height: size,
          opacity: 0.5 + ((i * 13) % 5) / 10,
          animationDuration: `${11 + ((i * 17) % 9)}s`,
          animationDelay: `-${(i * 23) % 14}s`,
          '--drift': `${((i * 29) % 40) - 20}px`,
          '--fall': `${height}px`,
        } as CSSProperties
      }),
    [count, height],
  )
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {flakes.map((style, i) => (
        <span key={i} className="snowflake" style={style} />
      ))}
    </div>
  )
}
