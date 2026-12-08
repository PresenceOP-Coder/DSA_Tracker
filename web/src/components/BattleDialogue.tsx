import { useEffect, useState } from 'react'
import { prefersReducedMotion, type EffectsLevel } from '../theme/effects'
import { getRotomAssets } from '../theme/pokemonAssets'
import { playBlip } from '../theme/sound'

export interface DialoguePart {
  speaker?: string
  label?: string
  text: string
}

interface BattleDialogueProps {
  messages: DialoguePart[]
  effects?: EffectsLevel
  className?: string
  onTypeTick?: () => void
}

export function BattleDialogue({
  messages,
  effects = 'full',
  className = '',
  onTypeTick,
}: BattleDialogueProps) {
  const [index, setIndex] = useState(0)
  const [charCount, setCharCount] = useState(0)

  const animate = effects !== 'off' && !prefersReducedMotion()
  const rotom = getRotomAssets()
  const serialized = messages.map((m) => `${m.label ?? ''}:${m.text}`).join('|')
  const safeIndex = Math.min(index, Math.max(0, messages.length - 1))
  const current = messages[safeIndex] ?? { text: '' }
  const fullText = current.text
  const isComplete = !animate || charCount >= fullText.length

  useEffect(() => {
    setIndex(0)
    setCharCount(animate ? 0 : (messages[0]?.text.length ?? 0))
  }, [animate, serialized])

  useEffect(() => {
    if (!animate) {
      setCharCount(fullText.length)
      return
    }
    if (charCount >= fullText.length) return
    const t = window.setTimeout(() => {
      setCharCount((c) => {
        const next = c + 1
        if (next % 3 === 0) {
          if (onTypeTick) onTypeTick()
          else playBlip('tick')
        }
        return next
      })
    }, 30)
    return () => window.clearTimeout(t)
  }, [animate, charCount, fullText.length, onTypeTick])

  if (messages.length === 0) return null

  const handleAdvance = () => {
    if (!isComplete) {
      setCharCount(fullText.length)
      return
    }
    if (safeIndex < messages.length - 1) {
      const nextIdx = safeIndex + 1
      setIndex(nextIdx)
      setCharCount(animate ? 0 : messages[nextIdx].text.length)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.code === 'Space' || e.key === 'Enter') {
      e.preventDefault()
      handleAdvance()
    }
  }

  const visibleText = isComplete ? fullText : fullText.slice(0, charCount)
  const hasMore = safeIndex < messages.length - 1

  return (
    <div
      className={`battle-dialogue ${className}`}
      role="button"
      tabIndex={0}
      onClick={handleAdvance}
      onKeyDown={handleKeyDown}
      aria-label={
        !isComplete
          ? 'Dialogue revealing, press Space or click to reveal all'
          : hasMore
            ? 'Press Space or click for next message'
            : 'Coach dialogue complete'
      }
    >
      <div className="battle-dialogue-avatar">
        <img
          src={effects === 'off' ? rotom.artworkUrl : rotom.animatedUrl}
          width={42}
          height={42}
          alt="Rotom coach"
          className={effects === 'off' ? '' : 'pixel-sprite'}
        />
      </div>

      <div className="battle-dialogue-body">
        <div className="battle-dialogue-head">
          <span className="battle-speaker-tag">
            {current.speaker ?? 'Rotom Coach'}
            {current.label ? ` · ${current.label}` : ''}
          </span>
          {messages.length > 1 && (
            <span className="battle-page-count">
              {safeIndex + 1}/{messages.length}
            </span>
          )}
        </div>
        <p className="battle-dialogue-text">{visibleText}</p>
        <div className="battle-dialogue-footer">
          <span className="battle-skip-hint">
            {!isComplete ? 'Click or Space to skip' : hasMore ? 'Click or Space for next' : ''}
          </span>
          {(hasMore || !isComplete) && (
            <span className="battle-next-arrow" aria-hidden="true">
              ▼
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
