import { useEffect, useState } from 'react'
import { Check, Lock } from 'lucide-react'
import type { Theme } from '../theme/copy'
import { prefersReducedMotion, type EffectsLevel } from '../theme/effects'
import {
  GAME_CONFIG,
  type ComputedTrainerProgress,
  type EvolutionStage,
} from '../theme/gameConfig'
import { getItemSprite, getMascotStageAssets } from '../theme/pokemonAssets'
import { playBlip } from '../theme/sound'
import { getTiltHandlers } from '../theme/tilt'
import { getSeenEvolutionStage, markEvolutionStageSeen } from '../theme/trainerState'
import { WeeklyCatchRing } from './WeeklyCatchRing'

interface TrainerCardProps {
  progress: ComputedTrainerProgress
  theme: Theme
  effects: EffectsLevel
}

export function TrainerCard({ progress, theme, effects }: TrainerCardProps) {
  const mascot = getMascotStageAssets(theme, progress.stage)
  const earnedCount = progress.badges.filter((b) => b.earned).length
  const animate = effects !== 'off' && !prefersReducedMotion()
  const tilt = getTiltHandlers(effects)

  const [reacting, setReacting] = useState(false)
  const [evoPhase, setEvoPhase] = useState<'idle' | 'silhouette' | 'flash' | 'revealed'>('idle')
  const [evoPrevStage, setEvoPrevStage] = useState<EvolutionStage | null>(null)
  const [evoShowNewShape, setEvoShowNewShape] = useState(true)
  const [evoPulseHigh, setEvoPulseHigh] = useState(false)

  // Occasional 15-28s companion reaction (Gengar squash-stretch / Alakazam aura levitate)
  useEffect(() => {
    if (effects !== 'full' || prefersReducedMotion()) return
    let waitId = 0
    let endId = 0
    const schedule = () => {
      const delay = 15000 + Math.random() * 13000
      waitId = window.setTimeout(() => {
        if (!document.hidden) {
          setReacting(true)
          endId = window.setTimeout(() => {
            setReacting(false)
            schedule()
          }, 950)
        } else {
          schedule()
        }
      }, delay)
    }
    schedule()
    return () => {
      window.clearTimeout(waitId)
      window.clearTimeout(endId)
    }
  }, [effects, theme])

  // Evolution sequence once per stage upgrade (skippable with Escape)
  useEffect(() => {
    const seen = getSeenEvolutionStage(theme)
    if (seen === null) {
      markEvolutionStageSeen(theme, progress.stage)
      return
    }
    if (progress.stage <= seen) return
    if (!animate) {
      markEvolutionStageSeen(theme, progress.stage)
      return
    }

    setEvoPrevStage(seen)
    setEvoPhase('silhouette')
    setEvoShowNewShape(false)
    setEvoPulseHigh(false)

    const timers: number[] = []
    let elapsed = 0
    const cadences = [300, 220, 160, 120, 95, 80, 75, 70]
    cadences.forEach((step, idx) => {
      elapsed += step
      timers.push(
        window.setTimeout(() => {
          setEvoShowNewShape(idx % 2 === 1)
          setEvoPulseHigh(idx % 2 === 0)
        }, elapsed)
      )
    })

    timers.push(
      window.setTimeout(() => {
        setEvoPhase('flash')
        setEvoShowNewShape(true)
        playBlip('evolve')
      }, elapsed + 90)
    )

    timers.push(
      window.setTimeout(() => {
        setEvoPhase('revealed')
        markEvolutionStageSeen(theme, progress.stage)
      }, elapsed + 320)
    )

    timers.push(
      window.setTimeout(() => {
        setEvoPhase('idle')
        setEvoPrevStage(null)
      }, elapsed + 3000)
    )

    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        timers.forEach((id) => window.clearTimeout(id))
        markEvolutionStageSeen(theme, progress.stage)
        setEvoPhase('idle')
        setEvoPrevStage(null)
      }
    }
    window.addEventListener('keydown', onEsc)

    return () => {
      timers.forEach((id) => window.clearTimeout(id))
      window.removeEventListener('keydown', onEsc)
    }
  }, [animate, progress.stage, theme])

  const prevMascot = evoPrevStage ? getMascotStageAssets(theme, evoPrevStage) : null
  const displayArt =
    evoPhase === 'silhouette' && !evoShowNewShape && prevMascot
      ? prevMascot.artworkUrl
      : mascot.artworkUrl

  return (
    <section
      className={`trainer-card game-panel has-folder-tab stagger-enter ${effects === 'full' ? 'tilt-card' : ''}`}
      aria-label="Trainer card and mastery badges"
      {...tilt}
    >
      <span className="folder-tab" aria-hidden="true">
        TRAINER CARD
      </span>
      <div className="trainer-card-main">
        <div
          className={`trainer-art-stage trainer-art-hero ${
            evoPhase !== 'idle' ? `evo-${evoPhase}` : ''
          } ${reacting ? (theme === 'dark' ? 'is-reacting-dark' : 'is-reacting-light') : ''}`}
        >
          <img
            src={displayArt}
            width={204}
            height={204}
            alt={`${mascot.name} official artwork`}
            className={`trainer-artwork trainer-artwork-hero ${animate && evoPhase === 'idle' ? 'trainer-artwork-bob' : ''} ${
              evoPhase === 'silhouette' ? (evoPulseHigh ? 'evo-pulse-hi' : 'evo-pulse-lo') : ''
            }`}
          />
          {evoPhase === 'flash' && <div className="evo-flash-overlay" aria-hidden="true" />}
          {evoPhase === 'revealed' && (
            <div className="evo-levelup-box" role="status" aria-live="polite">
              Level up! Evolved into {mascot.name}!
            </div>
          )}
          <div className="trainer-stage-foot">
            {effects !== 'off' && (
              <img
                src={mascot.animatedUrl}
                width={32}
                height={32}
                alt=""
                aria-hidden="true"
                className="pixel-sprite"
              />
            )}
            <span className="trainer-stage-chip">
              Stage {progress.stage}/3 · #{String(mascot.dex).padStart(3, '0')}
            </span>
          </div>
        </div>

        <div className="trainer-info">
          <div className="trainer-header-row">
            <div>
              <div className="trainer-id-strip">
                <span className="trainer-eyebrow">{mascot.title}</span>
                <span className="trainer-id-chip">IDNo. {progress.trainerIdNo}</span>
              </div>
              <h2 className="trainer-name">
                Trainer <span className="trainer-lv-pill">Lv. {progress.level}</span>
              </h2>
            </div>
            <div className="trainer-mastery-row">
              <WeeklyCatchRing completedCount={progress.weeklyReviewsCount} />
              <div className="trainer-mastery-box">
                <span className="trainer-mastery-num">{progress.masteryScore}</span>
                <span className="trainer-mastery-label">Mastery / 100</span>
              </div>
            </div>
          </div>

          <p className="muted-sm" style={{ margin: '2px 0 10px' }}>
            Companion: <strong>{mascot.name}</strong> · Recent solo rate:{' '}
            <strong>{Math.round(progress.soloRate * 100)}%</strong> · Review recall:{' '}
            <strong>{Math.round(progress.reviewSuccessRate * 100)}%</strong>
            {progress.stage < 3 && (
              <>
                {' '}
                · Next evolution at{' '}
                <strong>
                  {progress.stage === 1
                    ? GAME_CONFIG.mastery.stageThresholds.stage2
                    : GAME_CONFIG.mastery.stageThresholds.stage3}{' '}
                  mastery
                </strong>
              </>
            )}
          </p>

          <div className="trainer-xp-block">
            <div className="trainer-xp-labels">
              <span>Experience</span>
              <span className="td-mono">
                {progress.intoLevelXp} / {progress.spanXp} XP ({progress.totalXp} total)
              </span>
            </div>
            <div
              className="xpbar-track trainer-xp-track"
              role="progressbar"
              aria-label="Trainer XP bar"
              aria-valuenow={progress.progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="xpbar-fill"
                style={{ transform: `scaleX(${Math.max(0.02, progress.progressPct / 100)})` }}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="trainer-badges-section">
        <div className="trainer-badges-head">
          <span className="detail-section-label">
            Gym Badges Case ({earnedCount}/{progress.badges.length} earned)
          </span>
        </div>

        <div className="gym-badges-case">
          {progress.badges.map((badge) => (
            <div
              key={badge.id}
              className={`gym-badge-slot ${badge.earned ? 'earned' : 'locked'}`}
              title={`${badge.description} (${badge.progress})`}
            >
              <div className={`gym-crest gym-crest-${badge.shape} ${badge.earned ? 'is-earned' : 'is-silhouette'}`}>
                <img
                  src={getItemSprite(badge.iconKind)}
                  width={26}
                  height={26}
                  alt=""
                  aria-hidden="true"
                  className={`pixel-sprite gym-crest-sprite ${badge.earned ? '' : 'is-silhouette'}`}
                />
              </div>
              <div className="gym-badge-copy">
                <span className="trainer-badge-name">
                  {badge.earned ? (
                    <Check size={11} aria-label="Earned" className="badge-check" />
                  ) : (
                    <Lock size={10} aria-label="Locked" className="badge-lock" />
                  )}
                  {badge.name}
                </span>
                <span className="trainer-badge-progress">{badge.progress}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
