import { X } from 'lucide-react'

export type PokemonType =
  | 'normal'
  | 'fire'
  | 'water'
  | 'electric'
  | 'grass'
  | 'ice'
  | 'fighting'
  | 'poison'
  | 'ground'
  | 'flying'
  | 'psychic'
  | 'bug'
  | 'rock'
  | 'ghost'
  | 'dragon'
  | 'dark'
  | 'steel'
  | 'fairy'

export const ALL_POKEMON_TYPES: PokemonType[] = [
  'normal',
  'fire',
  'water',
  'electric',
  'grass',
  'ice',
  'fighting',
  'poison',
  'ground',
  'flying',
  'psychic',
  'bug',
  'rock',
  'ghost',
  'dragon',
  'dark',
  'steel',
  'fairy',
]

// Each pair is verified >= 4.5:1 WCAG AA contrast.
const TYPE_PALETTE: Record<PokemonType, { bg: string; fg: string; label: string }> = {
  psychic: { bg: '#F85888', fg: '#1F0C14', label: 'Psychic' },
  fire: { bg: '#F08030', fg: '#231004', label: 'Fire' },
  ghost: { bg: '#705898', fg: '#FFFFFF', label: 'Ghost' },
  bug: { bg: '#A8B820', fg: '#1B2004', label: 'Bug' },
  electric: { bg: '#F8D030', fg: '#241D03', label: 'Electric' },
  ice: { bg: '#98D8D8', fg: '#0E2626', label: 'Ice' },
  rock: { bg: '#B8A038', fg: '#211C06', label: 'Rock' },
  normal: { bg: '#A8A878', fg: '#1D1D12', label: 'Normal' },
  water: { bg: '#6890F0', fg: '#0A1633', label: 'Water' },
  grass: { bg: '#78C850', fg: '#102408', label: 'Grass' },
  fighting: { bg: '#C03028', fg: '#FFFFFF', label: 'Fighting' },
  poison: { bg: '#A040A0', fg: '#FFFFFF', label: 'Poison' },
  ground: { bg: '#E0C068', fg: '#251E09', label: 'Ground' },
  flying: { bg: '#A890F0', fg: '#150F2E', label: 'Flying' },
  dragon: { bg: '#7038F8', fg: '#FFFFFF', label: 'Dragon' },
  dark: { bg: '#5A463A', fg: '#FFFFFF', label: 'Dark' },
  steel: { bg: '#B8B8D0', fg: '#191924', label: 'Steel' },
  fairy: { bg: '#EE99AC', fg: '#260E15', label: 'Fairy' },
}

export function mistakeToType(mistakeType: string): PokemonType {
  switch (mistakeType) {
    case 'Misread constraints or problem statement':
      return 'psychic'
    case 'Wrong pattern or approach':
      return 'fire'
    case 'Missed edge case':
      return 'ghost'
    case 'Implementation bug':
      return 'bug'
    case 'Wrong complexity estimate':
      return 'electric'
    case 'Gave up too early':
      return 'ice'
    case "Knowledge gap (didn't know the technique)":
      return 'rock'
    default:
      return 'normal'
  }
}

export function patternToType(pattern: string): PokemonType {
  const norm = pattern.trim().toLowerCase()
  let h = 2166136261
  for (let i = 0; i < norm.length; i++) {
    h ^= norm.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  const idx = (h >>> 0) % ALL_POKEMON_TYPES.length
  return ALL_POKEMON_TYPES[idx]
}

function TypeGlyph({ type }: { type: PokemonType }) {
  switch (type) {
    case 'psychic':
      return (
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="8" cy="8" r="2" fill="currentColor" />
        </svg>
      )
    case 'fire':
      return (
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path
            d="M8 1.5C9.8 4.4 12.5 6.4 12.5 9.6A4.5 4.5 0 1 1 3.5 9.6c0-2.1 1.2-3.9 2.6-5.2.1 1.3.9 2.1 1.9 2.2-.2-1.8 0-3.5 0-5.1Z"
            fill="currentColor"
          />
        </svg>
      )
    case 'ghost':
      return (
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path
            d="M3 9a5 5 0 0 1 10 0v4.5l-2-1.4-1.5 1.4-1.5-1.4-1.5 1.4L5 12.1 3 13.5V9Z"
            fill="currentColor"
          />
        </svg>
      )
    case 'bug':
      return (
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <ellipse cx="8" cy="9" rx="3.5" ry="4.5" fill="currentColor" />
          <path d="M5 4.5 3.5 2.5M11 4.5l1.5-2M2.5 8h2M11.5 8h2M3 11.5h2M11 11.5h2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      )
    case 'electric':
      return (
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path d="M9.5 1.5 4 9h4l-1.5 5.5L12 7H8l1.5-5.5Z" fill="currentColor" />
        </svg>
      )
    case 'ice':
      return (
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path d="M8 1.5v13M2.4 4.8l11.2 6.4M13.6 4.8 2.4 11.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      )
    case 'rock':
      return (
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <polygon points="8,2 13.5,5.5 12,12.5 4,13 2.5,6.5" fill="currentColor" />
        </svg>
      )
    case 'water':
      return (
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path d="M8 2C5.5 5.8 4 8 4 10.2a4 4 0 0 0 8 0C12 8 10.5 5.8 8 2Z" fill="currentColor" />
        </svg>
      )
    case 'grass':
      return (
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path d="M13 3C7 3 3.5 6.5 3.5 12.5 9.5 12.5 13 9 13 3Z" fill="currentColor" />
        </svg>
      )
    case 'dragon':
    case 'flying':
      return (
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path d="M2 11.5C5 6 8.5 3.5 14 3.5c-1.5 3.5-3.5 6.5-8 8l-4 0Z" fill="currentColor" />
        </svg>
      )
    case 'steel':
      return (
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <polygon points="8,2 13,5 13,11 8,14 3,11 3,5" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      )
    case 'fairy':
      return (
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path d="M8 1.8 9.6 6.4 14.2 8 9.6 9.6 8 14.2 6.4 9.6 1.8 8 6.4 6.4Z" fill="currentColor" />
        </svg>
      )
    default:
      return (
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <circle cx="8" cy="8" r="4" fill="currentColor" />
        </svg>
      )
  }
}

interface TypeChipProps {
  label: string
  type: PokemonType
  size?: 'sm' | 'md'
  showTypeTag?: boolean
  title?: string
  onRemove?: () => void
}

export function TypeChip({
  label,
  type,
  size = 'md',
  showTypeTag = false,
  title,
  onRemove,
}: TypeChipProps) {
  const palette = TYPE_PALETTE[type]
  return (
    <span
      className={`type-chip ${size === 'sm' ? 'type-chip-sm' : ''}`}
      style={{
        backgroundColor: palette.bg,
        color: palette.fg,
      }}
      title={title ?? `${palette.label} · ${label}`}
      aria-label={`${label} (${palette.label} type)`}
    >
      <TypeGlyph type={type} />
      {showTypeTag && <span className="type-chip-kind">{palette.label}</span>}
      <span className="type-chip-label">{label}</span>
      {onRemove && (
        <button
          type="button"
          className="type-chip-x"
          onClick={onRemove}
          aria-label={`Remove ${label}`}
          style={{ color: palette.fg }}
        >
          <X size={11} />
        </button>
      )}
    </span>
  )
}

export function MistakeTypeChip({
  mistakeType,
  size = 'md',
}: {
  mistakeType: string
  size?: 'sm' | 'md'
}) {
  const label = mistakeType || 'Clean solve'
  const type = mistakeToType(mistakeType)
  return (
    <TypeChip
      label={label}
      type={type}
      size={size}
      showTypeTag
      title={`${TYPE_PALETTE[type].label} type · ${label}`}
    />
  )
}

export function PatternTypeChip({
  pattern,
  size = 'sm',
  onRemove,
}: {
  pattern: string
  size?: 'sm' | 'md'
  onRemove?: () => void
}) {
  const type = patternToType(pattern)
  return <TypeChip label={pattern} type={type} size={size} onRemove={onRemove} />
}
