import { OUTCOME_COPY } from '../theme/copy'
import { getItemSprite } from '../theme/pokemonAssets'
import type { Outcome } from '../types'

export function OutcomeIcon({ outcome, size = 13 }: { outcome: Outcome; size?: number }) {
  switch (outcome) {
    case 'solo':
      return (
        <img
          src={getItemSprite('poke-ball')}
          width={size + 2}
          height={size + 2}
          alt=""
          aria-hidden="true"
          className="pixel-sprite"
        />
      )
    case 'hint':
      return (
        <img
          src={getItemSprite('master-ball')}
          width={size + 2}
          height={size + 2}
          alt=""
          aria-hidden="true"
          className="pixel-sprite"
        />
      )
    case 'saw_solution':
      return (
        <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true">
          <path
            d="M1.5 8s2.4-4 6.5-4 6.5 4 6.5 4-2.4 4-6.5 4-6.5-4-6.5-4Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <circle cx="8" cy="8" r="2" fill="currentColor" />
        </svg>
      )
    case 'gave_up':
      return (
        <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true">
          <path
            d="M3 8h9.5M9 4.5 13 8l-4 3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )
  }
}

interface OutcomeBadgeProps {
  outcome: Outcome
  flavorText?: boolean
}

export function OutcomeBadge({ outcome, flavorText = true }: OutcomeBadgeProps) {
  const copy = OUTCOME_COPY[outcome] ?? {
    flavor: outcome,
    original: outcome,
    short: outcome,
  }
  const text = flavorText ? copy.flavor : copy.original
  return (
    <span
      className={`outcome-badge outcome-${outcome}`}
      title={`${copy.original} (${copy.flavor})`}
      aria-label={`${copy.original} — ${copy.flavor}`}
    >
      <OutcomeIcon outcome={outcome} size={12} />
      <span>{text}</span>
    </span>
  )
}
