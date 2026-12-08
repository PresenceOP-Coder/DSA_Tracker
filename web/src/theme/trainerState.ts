import type { ReviewRating } from '../types'
import type { Theme } from './copy'
import { computeReviewXpDelta, type EvolutionStage } from './gameConfig'

export const SOUND_STORAGE_KEY = 'dsa_journal_sound'
const XP_TRACKING_KEY = 'dsa_journal_xp_tracking_v1'
const EVOLUTION_SEEN_PREFIX = 'dsa_journal_evolution_stage_'

interface StoredXpTracking {
  extraReviewBonusXp: number
  goodOrEasyCount: number
  weeklyReviewTimestamps: number[]
  reviewStreak: number
}

function defaultTracking(): StoredXpTracking {
  return {
    extraReviewBonusXp: 0,
    goodOrEasyCount: 0,
    weeklyReviewTimestamps: [],
    reviewStreak: 0,
  }
}

export function loadXpTracking(): StoredXpTracking {
  try {
    const raw = localStorage.getItem(XP_TRACKING_KEY)
    if (!raw) return defaultTracking()
    const parsed = JSON.parse(raw) as Partial<StoredXpTracking>
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000
    const timestamps = Array.isArray(parsed.weeklyReviewTimestamps)
      ? parsed.weeklyReviewTimestamps.filter((t) => typeof t === 'number' && t >= weekAgo)
      : []
    return {
      extraReviewBonusXp: parsed.extraReviewBonusXp ?? 0,
      goodOrEasyCount: parsed.goodOrEasyCount ?? 0,
      weeklyReviewTimestamps: timestamps,
      reviewStreak: parsed.reviewStreak ?? 0,
    }
  } catch {
    return defaultTracking()
  }
}

function saveXpTracking(state: StoredXpTracking) {
  try {
    localStorage.setItem(XP_TRACKING_KEY, JSON.stringify(state))
  } catch {
    // ignore
  }
}

export function recordReviewAction(rating: ReviewRating): {
  xpDelta: number
  streakCount: number
} {
  const st = loadXpTracking()
  const xpDelta = computeReviewXpDelta(rating)
  st.extraReviewBonusXp += xpDelta
  if (rating === 'good' || rating === 'easy') {
    st.goodOrEasyCount += 1
    st.reviewStreak += 1
  } else if (rating === 'hard') {
    st.reviewStreak += 1
  } else {
    st.reviewStreak = 0
  }
  const now = Date.now()
  const weekAgo = now - 7 * 24 * 60 * 60 * 1000
  st.weeklyReviewTimestamps = [...st.weeklyReviewTimestamps.filter((t) => t >= weekAgo), now]
  saveXpTracking(st)
  emitXpGain(xpDelta, rating === 'again' ? 'Review logged' : `Review (${rating})`)
  return { xpDelta, streakCount: st.reviewStreak }
}

export function emitXpGain(delta: number, reason: string) {
  if (delta <= 0 || typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent('dsa:xp-gained', { detail: { delta, reason } }))
}

export function getInitialSoundEnabled(): boolean {
  try {
    return localStorage.getItem(SOUND_STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

export function setSoundEnabledStorage(enabled: boolean) {
  try {
    localStorage.setItem(SOUND_STORAGE_KEY, String(enabled))
  } catch {
    // ignore
  }
}

export function getSeenEvolutionStage(theme: Theme): EvolutionStage | null {
  try {
    const raw = localStorage.getItem(`${EVOLUTION_SEEN_PREFIX}${theme}`)
    if (raw === '1' || raw === '2' || raw === '3') return Number(raw) as EvolutionStage
  } catch {
    // ignore
  }
  return null
}

export function markEvolutionStageSeen(theme: Theme, stage: EvolutionStage) {
  try {
    localStorage.setItem(`${EVOLUTION_SEEN_PREFIX}${theme}`, String(stage))
  } catch {
    // ignore
  }
}
