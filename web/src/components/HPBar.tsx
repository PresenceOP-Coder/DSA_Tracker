import { useEffect, useState } from 'react'
import { prefersReducedMotion, type EffectsLevel } from '../theme/effects'

interface HPBarProps {
  value: number // 0..100
  label?: string
  showPercent?: boolean
  size?: 'sm' | 'md'
  effects?: EffectsLevel
  tone?: 'auto' | 'low'
  className?: string
}

export function HPBar({
  value,
  label,
  showPercent = true,
  size = 'md',
  effects = 'full',
  tone = 'auto',
  className = '',
}: HPBarProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)))
  const animate = effects !== 'off' && !prefersReducedMotion()
  const [renderValue, setRenderValue] = useState(animate ? 0 : clamped)

  useEffect(() => {
    if (!animate) {
      setRenderValue(clamped)
      return
    }
    const raf = window.requestAnimationFrame(() => {
      setRenderValue(clamped)
    })
    return () => window.cancelAnimationFrame(raf)
  }, [animate, clamped])

  const band = tone === 'low' ? 'hp-low' : clamped > 50 ? 'hp-high' : clamped >= 20 ? 'hp-mid' : 'hp-low'
  const textValue = label ?? `${clamped}%`

  return (
    <div className={`hpbar-wrap hpbar-${size} ${className}`}>
      <div className="hpbar-top">
        <span className="hpbar-tag">HP</span>
        <div
          className="hpbar-track"
          role="progressbar"
          aria-label={label ? `HP: ${label}` : 'HP bar'}
          aria-valuenow={clamped}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className={`hpbar-fill segmented-fill ${band}`}
            style={{ transform: `scaleX(${renderValue / 100})` }}
          />
        </div>
        {(label || showPercent) && <span className="hpbar-val">{textValue}</span>}
      </div>
    </div>
  )
}
