import { useEffect, useRef, useState } from 'react'
import { Flag, Pause, Play, RotateCcw, Trash2 } from 'lucide-react'
import type { Theme } from '../theme/copy'
import { prefersReducedMotion, type EffectsLevel } from '../theme/effects'
import type { EvolutionStage } from '../theme/gameConfig'
import { getMascotStageAssets } from '../theme/pokemonAssets'
import { formatDuration, type StuckEvent } from '../types'

interface TimerBarProps {
  elapsedSec: number
  isRunning: boolean
  stuckEvents: StuckEvent[]
  theme?: Theme
  stage?: EvolutionStage
  effects?: EffectsLevel
  embedded?: boolean
  onToggleRun: () => void
  onReset: () => void
  onSetElapsed: (sec: number) => void
  onAddStuck: (ev: StuckEvent) => void
  onRemoveStuck: (index: number) => void
}

export function TimerBar({
  elapsedSec,
  isRunning,
  stuckEvents,
  theme = 'light',
  stage = 3,
  effects = 'full',
  embedded = false,
  onToggleRun,
  onReset,
  onSetElapsed,
  onAddStuck,
  onRemoveStuck,
}: TimerBarProps) {
  const [capturingStuck, setCapturingStuck] = useState(false)
  const [stuckAtSec, setStuckAtSec] = useState(0)
  const [stuckNote, setStuckNote] = useState('')
  const [editingMinutes, setEditingMinutes] = useState(false)
  const [minInput, setMinInput] = useState('')
  const [vignetteFlash, setVignetteFlash] = useState(false)
  const [cardShake, setCardShake] = useState(false)
  const [startled, setStartled] = useState(false)
  const noteInputRef = useRef<HTMLInputElement>(null)
  const mascot = getMascotStageAssets(theme, stage)

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('dsa:timer-state', {
        detail: { running: isRunning, stuck: stuckEvents.length > 0 },
      })
    )
  }, [isRunning, stuckEvents.length])

  useEffect(() => {
    if (capturingStuck) {
      noteInputRef.current?.focus()
    }
  }, [capturingStuck])

  const handleOpenStuck = () => {
    setStuckAtSec(elapsedSec)
    setStuckNote('')
    setCapturingStuck(true)
    window.dispatchEvent(new CustomEvent('dsa:stuck'))
    if (effects !== 'off' && !prefersReducedMotion()) {
      setVignetteFlash(true)
      setCardShake(true)
      setStartled(true)
      window.setTimeout(() => setVignetteFlash(false), 180)
      window.setTimeout(() => setCardShake(false), 260)
      window.setTimeout(() => setStartled(false), 580)
    }
  }

  const handleSaveStuck = (e?: React.FormEvent) => {
    e?.preventDefault()
    onAddStuck({ at_sec: stuckAtSec, note: stuckNote.trim() })
    setCapturingStuck(false)
    setStuckNote('')
  }

  const commitManualMinutes = () => {
    const parsed = Number(minInput)
    if (!Number.isNaN(parsed) && parsed >= 0) {
      onSetElapsed(Math.round(parsed * 60))
    }
    setEditingMinutes(false)
  }

  const statusLabel = startled
    ? `${mascot.name} is startled!`
    : stuckEvents.length > 0
      ? `${mascot.name} flagged ${stuckEvents.length} stuck`
      : isRunning
        ? `${mascot.name} is tracking...`
        : `${mascot.name} standing by`

  const content = (
    <>
      <div className="pokedex-mascot-stage">
        <div
          className={`pokedex-mascot-wrap ${startled ? 'is-startled' : isRunning && effects !== 'off' ? 'is-walking' : ''}`}
        >
          <img
            src={mascot.artworkUrl}
            width={168}
            height={168}
            alt={mascot.name}
            className="pokedex-mascot-art"
          />
          {isRunning && effects !== 'off' && (
            <img
              src={mascot.animatedUrl}
              width={42}
              height={42}
              alt=""
              aria-hidden="true"
              className="pokedex-mascot-sprite pixel-sprite"
            />
          )}
          {startled && (
            <span className="timer-startle-bang" aria-hidden="true">
              !
            </span>
          )}
        </div>
        <span className="pokedex-mascot-caption">{statusLabel}</span>
      </div>

      <div className="timer-lcd-block">
        {editingMinutes ? (
          <form
            className="timer-edit-form"
            onSubmit={(e) => {
              e.preventDefault()
              commitManualMinutes()
            }}
          >
            <input
              type="number"
              min={0}
              step={0.5}
              className="timer-min-input"
              value={minInput}
              onChange={(e) => setMinInput(e.target.value)}
              onBlur={commitManualMinutes}
              placeholder="mins"
              autoFocus
            />
            <span className="muted-sm">min</span>
          </form>
        ) : (
          <button
            type="button"
            className={`timer-clock lcd-screen ${isRunning ? 'is-running' : ''}`}
            title="Click to set minutes manually"
            onClick={() => {
              setMinInput(elapsedSec > 0 ? String(Math.round((elapsedSec / 60) * 10) / 10) : '')
              setEditingMinutes(true)
            }}
          >
            <span className="lcd-scanline-label" aria-hidden="true">
              {isRunning ? 'REC ●' : 'TIME'}
            </span>
            <span>{formatDuration(elapsedSec)}</span>
          </button>
        )}

        <div className="timer-actions">
          <button
            type="button"
            className={`btn ${isRunning ? 'btn-secondary' : 'btn-primary'}`}
            onClick={onToggleRun}
          >
            {isRunning ? <Pause size={15} /> : <Play size={15} />}
            {isRunning ? 'Pause' : elapsedSec > 0 ? 'Resume' : 'Start'}
          </button>

          <button
            type="button"
            className="btn btn-stuck"
            onClick={handleOpenStuck}
            title="Timestamp a stuck moment"
          >
            <Flag size={15} />
            I&apos;m stuck
          </button>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onReset}
            disabled={elapsedSec === 0 && stuckEvents.length === 0 && !isRunning}
            title="Reset timer and stuck events"
            aria-label="Reset timer"
          >
            <RotateCcw size={15} />
          </button>
        </div>
      </div>
    </>
  )

  return (
    <>
      {vignetteFlash && <div className="stuck-vignette" aria-hidden="true" />}
      {embedded ? (
        <div className={`pokedex-timer-inner ${cardShake ? 'timer-card-shake' : ''}`} aria-label="Problem timer">
          {content}
          {capturingStuck && (
            <form className="stuck-capture" onSubmit={handleSaveStuck}>
              <span className="stuck-stamp">@ {formatDuration(stuckAtSec)}</span>
              <input
                ref={noteInputRef}
                type="text"
                className="input"
                value={stuckNote}
                onChange={(e) => setStuckNote(e.target.value)}
                placeholder="One line on what you were thinking when you got stuck..."
              />
              <button type="submit" className="btn btn-primary btn-sm">
                Log
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setCapturingStuck(false)}
              >
                Cancel
              </button>
            </form>
          )}

          {stuckEvents.length > 0 && (
            <ul className="stuck-list" aria-label="Stuck timeline">
              {stuckEvents.map((ev, idx) => (
                <li key={`${ev.at_sec}-${idx}`} className="stuck-item stuck-item-enter">
                  <span className="stuck-stamp">{formatDuration(ev.at_sec)}</span>
                  <span className="stuck-note">
                    {ev.note || <em className="muted">No note recorded</em>}
                  </span>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => onRemoveStuck(idx)}
                    aria-label="Remove stuck event"
                  >
                    <Trash2 size={13} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <section
          className={`timer-card game-panel has-folder-tab ${cardShake ? 'timer-card-shake' : ''}`}
          aria-label="Problem timer"
        >
          <span className="folder-tab" aria-hidden="true">
            SESSION TIMER
          </span>
          <div className="timer-row">{content}</div>

          {capturingStuck && (
            <form className="stuck-capture" onSubmit={handleSaveStuck}>
              <span className="stuck-stamp">@ {formatDuration(stuckAtSec)}</span>
              <input
                ref={noteInputRef}
                type="text"
                className="input"
                value={stuckNote}
                onChange={(e) => setStuckNote(e.target.value)}
                placeholder="One line on what you were thinking when you got stuck..."
              />
              <button type="submit" className="btn btn-primary btn-sm">
                Log
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setCapturingStuck(false)}
              >
                Cancel
              </button>
            </form>
          )}

          {stuckEvents.length > 0 && (
            <ul className="stuck-list" aria-label="Stuck timeline">
              {stuckEvents.map((ev, idx) => (
                <li key={`${ev.at_sec}-${idx}`} className="stuck-item stuck-item-enter">
                  <span className="stuck-stamp">{formatDuration(ev.at_sec)}</span>
                  <span className="stuck-note">
                    {ev.note || <em className="muted">No note recorded</em>}
                  </span>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => onRemoveStuck(idx)}
                    aria-label="Remove stuck event"
                  >
                    <Trash2 size={13} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  )
}
