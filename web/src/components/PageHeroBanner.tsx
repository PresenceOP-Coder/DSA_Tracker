import type React from 'react'
import type { Theme } from '../theme/copy'
import type { EvolutionStage } from '../theme/gameConfig'
import { getMascotStageAssets } from '../theme/pokemonAssets'

interface PageHeroBannerProps {
  title: string
  subtitle: string
  theme: Theme
  stage?: EvolutionStage
  actions?: React.ReactNode
}

export function PageHeroBanner({
  title,
  subtitle,
  theme,
  stage = 3,
  actions,
}: PageHeroBannerProps) {
  const mascot = getMascotStageAssets(theme, stage)

  return (
    <section className="hero-banner game-panel" aria-label={title}>
      <div className="hero-banner-copy">
        <h1 className="page-title hero-title">{title}</h1>
        <div className="speech-bubble">
          <p className="speech-bubble-text">{subtitle}</p>
        </div>
        {actions && <div className="hero-actions">{actions}</div>}
      </div>

      <div className="hero-mascot-stage">
        <img
          src={mascot.artworkUrl}
          width={216}
          height={216}
          alt={`${mascot.name} companion artwork`}
          className="hero-mascot-art"
        />
      </div>
    </section>
  )
}
