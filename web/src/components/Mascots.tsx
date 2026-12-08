import type { ReactNode } from 'react'
import type { Theme } from '../theme/copy'
import type { EffectsLevel } from '../theme/effects'
import type { EvolutionStage } from '../theme/gameConfig'
import { getItemSprite, getMascotStageAssets } from '../theme/pokemonAssets'

export function BrandMascotLogo({
  theme,
  stage = 3,
}: {
  theme: Theme
  stage?: EvolutionStage
}) {
  const mascot = getMascotStageAssets(theme, stage)
  return (
    <img
      src={mascot.artworkUrl}
      width={28}
      height={28}
      alt=""
      aria-hidden="true"
      className="mascot-logo"
    />
  )
}

export function EmptyStateMascot({
  theme,
  stage = 3,
  effects = 'full',
  size = 180,
  heading,
  message,
  children,
}: {
  theme: Theme
  stage?: EvolutionStage
  effects?: EffectsLevel
  size?: number
  heading?: string
  message?: string
  children?: ReactNode
}) {
  const mascot = getMascotStageAssets(theme, stage)
  const useStatic = effects === 'off'
  const img = (
    <div className="empty-hero-art-wrap">
      <img
        src={mascot.artworkUrl}
        width={size}
        height={size}
        alt={`${mascot.name} artwork`}
        className={`empty-mascot-hero ${!useStatic ? 'is-alive' : ''}`}
      />
      {!useStatic && (
        <img
          src={mascot.animatedUrl}
          width={40}
          height={40}
          alt=""
          aria-hidden="true"
          className="empty-mascot-mini pixel-sprite"
        />
      )}
    </div>
  )

  if (!heading && !message && !children) {
    return img
  }

  return (
    <div className="empty-hero-panel game-panel has-inner-frame">
      {img}
      <div className="empty-hero-dialog">
        {heading && <h2 className="empty-hero-title">{heading}</h2>}
        {message && (
          <div className="speech-bubble empty-hero-bubble">
            <p>{message}</p>
          </div>
        )}
        {children && <div className="empty-hero-actions">{children}</div>}
      </div>
    </div>
  )
}

export function ThemeSpinner({ label = 'Loading...' }: { theme?: Theme; label?: string }) {
  const pokeBall = getItemSprite('poke-ball')
  return (
    <div className="theme-spinner-wrap" role="status" aria-live="polite">
      <img
        src={pokeBall}
        width={28}
        height={28}
        alt=""
        aria-hidden="true"
        className="theme-spinner pixel-sprite"
      />
      <span className="muted-sm">{label}</span>
    </div>
  )
}
