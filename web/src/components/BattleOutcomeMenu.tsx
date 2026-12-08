import type { CSSProperties } from 'react'
import { OUTCOME_COPY } from '../theme/copy'
import { OUTCOMES, type Outcome } from '../types'
import { OutcomeIcon } from './OutcomeBadge'

const OUTCOME_DESCRIPTIONS: Record<Outcome, string> = {
  solo: 'Caught cleanly! Full mastery & streak credit — no hints needed.',
  hint: 'Caught with support — scheduled sooner in Training to lock in recall.',
  saw_solution: 'Logged as Seen — re-solve blind later to earn Shiny redemption!',
  gave_up: 'It fled into the shadows! Re-solve solo later to register full color.',
}

interface BattleOutcomeMenuProps {
  value: Outcome
  onChange: (outcome: Outcome) => void
  flavorText?: boolean
}

export function BattleOutcomeMenu({
  value,
  onChange,
  flavorText = true,
}: BattleOutcomeMenuProps) {
  const activeIdx = Math.max(
    0,
    OUTCOMES.findIndex((o) => o.value === value)
  )
  const activeCol = activeIdx % 2
  const activeRow = Math.floor(activeIdx / 2)
  const activeOutcome = OUTCOMES[activeIdx] ?? OUTCOMES[0]

  const moveSelection = (idx: number, dir: 'up' | 'down' | 'left' | 'right') => {
    let row = Math.floor(idx / 2)
    let col = idx % 2
    if (dir === 'left' || dir === 'right') col = col === 0 ? 1 : 0
    if (dir === 'up' || dir === 'down') row = row === 0 ? 1 : 0
    const nextIdx = row * 2 + col
    onChange(OUTCOMES[nextIdx].value)
    const buttons = document.querySelectorAll<HTMLButtonElement>('.battle-menu-option')
    buttons[nextIdx]?.focus()
  }

  const handleKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      moveSelection(idx, 'right')
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      moveSelection(idx, 'left')
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      moveSelection(idx, 'down')
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      moveSelection(idx, 'up')
    }
  }

  return (
    <div className="battle-dialog-shell">
      <div className="battle-dialog-info lcd-screen">
        <span className="battle-dialog-kicker">COMMAND BRIEF · {activeOutcome.label.toUpperCase()}</span>
        <p className="battle-dialog-desc">{OUTCOME_DESCRIPTIONS[activeOutcome.value]}</p>
        <span className="battle-next-arrow battle-dialog-blink" aria-hidden="true">
          ▼
        </span>
      </div>

      <div
        className="battle-menu"
        role="radiogroup"
        aria-label="Attempt outcome"
        style={
          {
            '--cursor-col': activeCol,
            '--cursor-row': activeRow,
          } as CSSProperties
        }
      >
        <div className="battle-menu-cursor" aria-hidden="true">
          ▶
        </div>
        {OUTCOMES.map((o, idx) => {
          const selected = value === o.value
          const flavor = OUTCOME_COPY[o.value]?.flavor ?? o.label
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={o.label}
              title={o.label}
              className={`battle-menu-option outcome-${o.value} ${selected ? 'active' : ''}`}
              onClick={() => onChange(o.value)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
            >
              <OutcomeIcon outcome={o.value} size={15} />
              <span className="battle-menu-labels">
                <span className="battle-menu-primary">{flavorText ? flavor : o.label}</span>
                {flavorText && flavor !== o.label && (
                  <span className="battle-menu-sub">{o.label}</span>
                )}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
