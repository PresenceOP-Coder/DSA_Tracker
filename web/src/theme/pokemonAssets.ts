/// <reference types="vite/client" />
import type { PokemonType } from '../components/TypeChip'
import type { Theme } from './copy'
import { GAME_CONFIG, type EvolutionStage } from './gameConfig'

const coreModules = import.meta.glob<string>('../assets/pokemon/core/*.webp', {
  eager: true,
  import: 'default',
})

const coreShinyModules = import.meta.glob<string>('../assets/pokemon/core/shiny/*.webp', {
  eager: true,
  import: 'default',
})

const pokedexModules = import.meta.glob<string>('../assets/pokemon/pokedex/*.webp', {
  eager: true,
  import: 'default',
})

const pokedexShinyModules = import.meta.glob<string>('../assets/pokemon/pokedex/shiny/*.webp', {
  eager: true,
  import: 'default',
})

const animatedModules = import.meta.glob<string>('../assets/pokemon/animated/*.gif', {
  eager: true,
  import: 'default',
})

const itemModules = import.meta.glob<string>('../assets/pokemon/items/*.webp', {
  eager: true,
  import: 'default',
})

const typeModules = import.meta.glob<string>('../assets/pokemon/types/*.webp', {
  eager: true,
  import: 'default',
})

const TYPE_TO_ID: Record<PokemonType, number> = {
  normal: 1,
  fighting: 2,
  flying: 3,
  poison: 4,
  ground: 5,
  rock: 6,
  bug: 7,
  ghost: 8,
  steel: 9,
  fire: 10,
  water: 11,
  grass: 12,
  electric: 13,
  psychic: 14,
  ice: 15,
  dragon: 16,
  dark: 17,
  fairy: 18,
}

const PARTY_POOL_DEXES = [
  25, 63, 64, 65, 92, 93, 94, 133, 137, 196, 197, 479,
] as const

export function getCoreArtwork(dex: number, shiny = false): string {
  if (shiny) {
    return coreShinyModules[`../assets/pokemon/core/shiny/${dex}.webp`] ?? ''
  }
  return coreModules[`../assets/pokemon/core/${dex}.webp`] ?? ''
}

export function getPokedexArtwork(dex: number, shiny = false): string {
  if (shiny) {
    return pokedexShinyModules[`../assets/pokemon/pokedex/shiny/${dex}.webp`] ?? ''
  }
  return pokedexModules[`../assets/pokemon/pokedex/${dex}.webp`] ?? ''
}

export function getAnimatedSprite(dex: number): string {
  return animatedModules[`../assets/pokemon/animated/${dex}.gif`] ?? ''
}

export function getItemSprite(item: 'poke-ball' | 'master-ball' | 'rare-candy'): string {
  return itemModules[`../assets/pokemon/items/${item}.webp`] ?? ''
}

export function getTypeIcon(type: PokemonType): string {
  const id = TYPE_TO_ID[type]
  return typeModules[`../assets/pokemon/types/${id}.webp`] ?? ''
}

export function getMascotStageAssets(theme: Theme, stage: EvolutionStage, shiny = false) {
  const desc = GAME_CONFIG.evolutionLines[theme][stage]
  return {
    ...desc,
    artworkUrl: getCoreArtwork(desc.dex, shiny),
    animatedUrl: getAnimatedSprite(desc.dex),
  }
}

export function getRotomAssets(shiny = false) {
  return {
    dex: 479,
    name: 'Rotom',
    artworkUrl: getCoreArtwork(479, shiny),
    animatedUrl: getAnimatedSprite(479),
  }
}

export function getProblemDex(problemId: number): { dex: number; code: string } {
  const mixed = Math.imul(Math.abs(problemId) + 17, 2654435761) >>> 0
  const dex = (mixed % 150) + 1
  return {
    dex,
    code: `#${String(dex).padStart(3, '0')}`,
  }
}

export function getPatternAnimatedDex(pattern: string): number {
  const norm = pattern.trim().toLowerCase()
  let h = 2166136261
  for (let i = 0; i < norm.length; i++) {
    h ^= norm.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return PARTY_POOL_DEXES[(h >>> 0) % PARTY_POOL_DEXES.length]
}
