import { GAME_CONFIG } from '../theme/gameConfig'
import { getItemSprite } from '../theme/pokemonAssets'

interface WeeklyCatchRingProps {
  completedCount: number
  target?: number
}

export function WeeklyCatchRing({
  completedCount,
  target = GAME_CONFIG.weeklyReviewTarget,
}: WeeklyCatchRingProps) {
  const ratio = Math.max(0, Math.min(1, completedCount / Math.max(1, target)))
  const pct = Math.round(ratio * 100)
  const complete = completedCount >= target
  const r = 18
  const circ = 2 * Math.PI * r
  const offset = circ * (1 - ratio)

  return (
    <div
      className={`weekly-catch-ring ${complete ? 'is-complete' : ''}`}
      title={`Weekly review target: ${completedCount} / ${target} reviews`}
      aria-label={`Weekly review goal: ${completedCount} of ${target} completed (${pct}%)`}
    >
      <div className="catch-ring-visual">
        <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
          <circle className="catch-ring-track" cx="22" cy="22" r={r} />
          <circle
            className="catch-ring-arc"
            cx="22"
            cy="22"
            r={r}
            strokeDasharray={circ}
            strokeDashoffset={offset}
          />
        </svg>
        <img
          src={getItemSprite(complete ? 'master-ball' : 'poke-ball')}
          width={22}
          height={22}
          alt=""
          aria-hidden="true"
          className={`pixel-sprite catch-ring-ball ${ratio >= 0.75 ? 'is-opening' : ''}`}
        />
      </div>
      <div className="catch-ring-copy">
        <span className="catch-ring-title">
          {completedCount}/{target} weekly
        </span>
        <span className="catch-ring-sub">
          {complete ? 'Caught weekly goal!' : `${pct}% target`}
        </span>
      </div>
    </div>
  )
}
