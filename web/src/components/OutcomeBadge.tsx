import { OUTCOME_COPY } from '../theme/copy'
import type { Outcome } from '../types'

export function OutcomeIcon({ outcome, size = 13 }: { outcome: Outcome; size?: number }) {
  switch (outcome) {
    case 'solo':
      return (
        <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true">
          <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M2.2 8h3.6M10.2 8h3.6" stroke="currentColor" strokeWidth="1.6" />
          <circle cx="8" cy="8" r="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      )
    case 'hint':
      return (
        <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true">
          <circle cx="7.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M2.2 8.5h3.2M9.6 8.5h3.2" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="7.5" cy="8.5" r="1.7" fill="currentColor" />
          <path d="M13 1.5l.6 1.4L15 3.5l-1.4.6L13 5.5l-.6-1.4L11 3.5l1.4-.6Z" fill="currentColor" />
        </svg>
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
