import { useEffect, useState } from 'react'
import type { Theme } from '../theme/copy'
import type { EffectsLevel } from '../theme/effects'
import type { EvolutionStage } from '../theme/gameConfig'
import { getItemSprite, getMascotStageAssets } from '../theme/pokemonAssets'

interface AmbientLayerProps {
  theme: Theme
  effects: EffectsLevel
  stage?: EvolutionStage
}

const TWINKLE_DOTS = [
  { left: '8%', top: '16%', delay: '0s', dur: '3.6s' },
  { left: '22%', top: '12%', delay: '1.1s', dur: '4.2s' },
  { left: '38%', top: '20%', delay: '0.5s', dur: '3.9s' },
  { left: '72%', top: '18%', delay: '0.9s', dur: '3.4s' },
  { left: '88%', top: '14%', delay: '2.2s', dur: '4.0s' },
  { left: '14%', top: '52%', delay: '1.4s', dur: '4.6s' },
  { left: '84%', top: '48%', delay: '0.3s', dur: '3.8s' },
  { left: '26%', top: '82%', delay: '2.0s', dur: '4.3s' },
]

export function AmbientLayer({ theme, effects, stage = 3 }: AmbientLayerProps) {
  const [paused, setPaused] = useState(() =>
    typeof document !== 'undefined' ? document.hidden : false
  )
  const [inputFocused, setInputFocused] = useState(false)
  const [mood, setMood] = useState<'idle' | 'stuck' | 'saved'>('idle')

  useEffect(() => {
    const onVis = () => setPaused(document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  useEffect(() => {
    if (effects !== 'full' || theme !== 'dark') return
    const isField = (el: EventTarget | null) =>
      el instanceof HTMLInputElement ||
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement

    const onFocusIn = (e: FocusEvent) => {
      if (isField(e.target)) setInputFocused(true)
    }
    const onFocusOut = () => {
      setInputFocused(isField(document.activeElement))
    }
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', onFocusOut)
    return () => {
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', onFocusOut)
    }
  }, [effects, theme])

  useEffect(() => {
    if (effects !== 'full' || theme !== 'dark') return
    let timer = 0
    const onStuck = () => {
      window.clearTimeout(timer)
      setMood('stuck')
      timer = window.setTimeout(() => setMood('idle'), 1000)
    }
    const onSaved = () => {
      window.clearTimeout(timer)
      setMood('saved')
      timer = window.setTimeout(() => setMood('idle'), 1200)
    }
    window.addEventListener('dsa:stuck', onStuck)
    window.addEventListener('dsa:saved', onSaved)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('dsa:stuck', onStuck)
      window.removeEventListener('dsa:saved', onSaved)
    }
  }, [effects, theme])

  const pokeBall = getItemSprite('poke-ball')

  return (
    <div
      className={`ambient-root ${paused ? 'ambient-paused' : ''}`}
      aria-hidden="true"
    >
      {/* Static faint Poké Ball & type-symbol corner watermarks */}
      <div className="corner-watermark corner-watermark-tl" />
      <img
        src={pokeBall}
        width={220}
        height={220}
        alt=""
        className="pixel-sprite corner-watermark-ball"
      />

      {effects === 'full' && theme === 'dark' && (
        <div
          className={`gengar-peeker ${inputFocused ? 'dimmed' : ''} ${
            mood === 'stuck' ? 'is-stuck' : mood === 'saved' ? 'is-saved' : ''
          }`}
        >
          <img
            src={getMascotStageAssets('dark', stage).artworkUrl}
            width={54}
            height={54}
            alt=""
            className="gengar-peeker-img"
          />
        </div>
      )}

      {effects === 'full' && theme === 'light' && (
        <div className="alakazam-twinkles">
          {TWINKLE_DOTS.map((d, i) => (
            <span
              key={i}
              className="twinkle-dot"
              style={{
                left: d.left,
                top: d.top,
                animationDelay: d.delay,
                animationDuration: d.dur,
              }}
            />
          ))}
        </div>
      )}
    </div>
  )
}
