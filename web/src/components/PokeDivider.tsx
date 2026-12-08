import { getItemSprite } from '../theme/pokemonAssets'

export function PokeDivider({ label }: { label?: string }) {
  return (
    <div className="poke-divider" role="separator" aria-label={label}>
      <span className="poke-divider-line" />
      <img
        src={getItemSprite('poke-ball')}
        width={18}
        height={18}
        alt=""
        aria-hidden="true"
        className="pixel-sprite poke-divider-ball"
      />
      <span className="poke-divider-line" />
    </div>
  )
}
