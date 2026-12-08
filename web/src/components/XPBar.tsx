import { useEffect, useRef, useState } from 'react'
import type { Theme } from '../theme/copy'
import { prefersReducedMotion, type EffectsLevel } from '../theme/effects'
import { getEvolutionDescriptor, type ComputedTrainerProgress } from '../theme/gameConfig'
import { playBlip } from '../theme/sound'

interface XPBarProps {
  progress: ComputedTrainerProgress
  theme: Theme
  effects: EffectsLevel
}

interface FloatingDelta {
  id: number
  delta: number
  reason: string
}

export function XPBar({ progress, theme, effects }: XPBarProps) {
  const [floats, setFloats] = useState<FloatingDelta[]>([])
  const [levelUpFlash, setLevelUpFlash] = useState<number | null>(null)
  const prevLevelRef = useRef<number | null>(null)
  const seqRef = useRef(0)

  const animate = effects !== 'off' && !prefersReducedMotion()
  const stageInfo = getEvolutionDescriptor(theme, progress.stage)

  useEffect(() => {
    if (prevLevelRef.current !== null && progress.level > prevLevelRef.current) {
      setLevelUpFlash(progress.level)
      playBlip('levelup')
      const t = window.setTimeout(() => setLevelUpFlash(null), 2400)
      prevLevelRef.current = progress.level
      return () => window.clearTimeout(t)
    }
    prevLevelRef.current = progress.level
  }, [progress.level])

  useEffect(() => {
    const onGain = (ev: Event) => {
      const detail = (ev as CustomEvent<{ delta: number; reason: string }>).detail
      if (!detail || detail.delta <= 0) return
      playBlip('xp')
      const id = ++seqRef.current
      setFloats((prev) => [...prev.slice(-2), { id, delta: detail.delta, reason: detail.reason }])
      window.setTimeout(() => {
        setFloats((prev) => prev.filter((f) => f.id !== id))
      }, 1500)
    }
    window.addEventListener('dsa:xp-gained', onGain)
    return () => window.removeEventListener('dsa:xp-gained', onGain)
  }, [])

  return (
    <div className="xpbar-strip" aria-label="Trainer XP and Mastery progress">
      <div className="xpbar-inner lcd-screen">
        <div className="xpbar-meta">
          <span className="xpbar-level">LV.{progress.level}</span>
          <span className="xpbar-companion">
            {stageInfo.name} · Mastery {progress.masteryScore}%
          </span>
        </div>

        <div
          className="xpbar-track"
          role="progressbar"
          aria-label="Level XP progress"
          aria-valuenow={progress.progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="xpbar-fill segmented-fill"
            style={{
              transform: `scaleX(${Math.max(0.02, progress.progressPct / 100)})`,
            }}
          />
        </div>

        <div className="xpbar-numbers">
          <span>
            {progress.intoLevelXp} / {progress.spanXp} XP
          </span>

          {floats.map((f) => (
            <span
              key={f.id}
              className={`xp-float-badge ${animate ? 'xp-float-anim' : ''}`}
              role="status"
              aria-live="polite"
              title={f.reason}
            >
              +{f.delta} XP
            </span>
          ))}

          {levelUpFlash !== null && (
            <span
              className={`levelup-pill ${animate ? 'levelup-burst' : ''}`}
              role="status"
              aria-live="polite"
            >
              Level Up! Lv. {levelUpFlash}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
