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
}: {
  theme: Theme
  stage?: EvolutionStage
  effects?: EffectsLevel
}) {
  const mascot = getMascotStageAssets(theme, stage)
  const useStatic = effects === 'off'
  return (
    <img
      src={useStatic ? mascot.artworkUrl : mascot.animatedUrl}
      width={72}
      height={72}
      alt={`${mascot.name} sprite`}
      className={`empty-mascot ${useStatic ? '' : 'pixel-sprite'}`}
    />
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
