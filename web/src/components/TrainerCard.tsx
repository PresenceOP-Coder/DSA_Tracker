import { Check, Lock } from 'lucide-react'
import type { Theme } from '../theme/copy'
import type { EffectsLevel } from '../theme/effects'
import { GAME_CONFIG, type ComputedTrainerProgress } from '../theme/gameConfig'
import { getItemSprite, getMascotStageAssets } from '../theme/pokemonAssets'
import { WeeklyCatchRing } from './WeeklyCatchRing'

interface TrainerCardProps {
  progress: ComputedTrainerProgress
  theme: Theme
  effects: EffectsLevel
}

export function TrainerCard({ progress, theme }: TrainerCardProps) {
  const mascot = getMascotStageAssets(theme, progress.stage)
  const earnedCount = progress.badges.filter((b) => b.earned).length

  return (
    <section className="trainer-card" aria-label="Trainer card and mastery badges">
      <div className="trainer-card-main">
        <div className="trainer-art-stage">
          <img
            src={mascot.artworkUrl}
            width={116}
            height={116}
            alt={`${mascot.name} official artwork`}
            className="trainer-artwork"
          />
          <span className="trainer-stage-chip">
            Stage {progress.stage}/3 · #{String(mascot.dex).padStart(3, '0')}
          </span>
        </div>

        <div className="trainer-info">
          <div className="trainer-header-row">
            <div>
              <span className="trainer-eyebrow">{mascot.title}</span>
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
            Gym Badges ({earnedCount}/{progress.badges.length} earned)
          </span>
        </div>

        <div className="trainer-badges-grid">
          {progress.badges.map((badge) => (
            <div
              key={badge.id}
              className={`trainer-badge ${badge.earned ? 'earned' : 'locked'}`}
              title={`${badge.description} (${badge.progress})`}
            >
              <img
                src={getItemSprite(badge.iconKind)}
                width={22}
                height={22}
                alt=""
                aria-hidden="true"
                className={`pixel-sprite trainer-badge-icon ${badge.earned ? '' : 'dimmed'}`}
              />
              <div className="trainer-badge-copy">
                <span className="trainer-badge-name">
                  {badge.earned ? (
                    <Check size={12} aria-label="Earned" className="badge-check" />
                  ) : (
                    <Lock size={11} aria-label="Locked" className="badge-lock" />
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
