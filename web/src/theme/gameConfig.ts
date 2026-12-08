import type { Attempt, Outcome, ReviewCard, ReviewRating } from '../types'
import type { Theme } from './copy'

export type EvolutionStage = 1 | 2 | 3

export interface GameProgressInput {
  attempts: Attempt[]
  reviewCards: ReviewCard[]
  extraReviewBonusXp: number
  goodOrEasyCount: number
  weeklyReviewsCount: number
}

export interface BadgeContext {
  attempts: Attempt[]
  reviewCards: ReviewCard[]
  masteryScore: number
  goodOrEasyCount: number
  weeklyReviewsCount: number
  redemptionProblemIds: Set<number>
  specificClickCount: number
  bestPatternSoloStreak: { pattern: string; streak: number }
  stuckNotesCount: number
  uniquePatternsCount: number
}

export type BadgeShape = 'diamond' | 'hex' | 'round'

export interface BadgeRule {
  id: string
  name: string
  description: string
  iconKind: 'poke-ball' | 'master-ball' | 'rare-candy'
  shape: BadgeShape
  evaluate: (ctx: BadgeContext) => { earned: boolean; progress: string }
}

export interface BadgeStatus {
  id: string
  name: string
  description: string
  iconKind: 'poke-ball' | 'master-ball' | 'rare-candy'
  shape: BadgeShape
  earned: boolean
  progress: string
}

export const GAME_CONFIG = {
  weeklyReviewTarget: 20,
  mastery: {
    recentAttemptsWindow: 20,
    soloWeight: 0.65,
    reviewSuccessWeight: 0.35,
    stageThresholds: {
      stage2: 40,
      stage3: 75,
    },
  },
  xp: {
    minClickLengthForXp: 24,
    substantiveClick: 15,
    aiSpecificClickBonus: 25,
    reviewComplete: 10,
    ratingGoodBonus: 12,
    ratingEasyBonus: 18,
    blindRedemption: 40,
    easyProblemRequiresSpecificOrReview: true,
  },
  evolutionLines: {
    light: {
      1: { dex: 63, name: 'Abra', title: 'Psi Initiate' },
      2: { dex: 64, name: 'Kadabra', title: 'Focus Adepts' },
      3: { dex: 65, name: 'Alakazam', title: 'Psychic Master' },
    },
    dark: {
      1: { dex: 92, name: 'Gastly', title: 'Shadow Whisper' },
      2: { dex: 93, name: 'Haunter', title: 'Night Stalker' },
      3: { dex: 94, name: 'Gengar', title: 'Haunted Archon' },
    },
  } as const,
} as const

export const BADGE_RULES: BadgeRule[] = [
  {
    id: 'pattern-solo-streak',
    name: 'Pattern Mastery',
    description: '5 solo solves in a row in any single pattern',
    iconKind: 'master-ball',
    shape: 'diamond',
    evaluate: (ctx) => ({
      earned: ctx.bestPatternSoloStreak.streak >= 5,
      progress:
        ctx.bestPatternSoloStreak.pattern !== ''
          ? `${Math.min(ctx.bestPatternSoloStreak.streak, 5)}/5 (${ctx.bestPatternSoloStreak.pattern})`
          : '0/5',
    }),
  },
  {
    id: 'good-easy-reviews',
    name: 'Sharp Recall',
    description: '10 reviews rated Good or Easy',
    iconKind: 'poke-ball',
    shape: 'hex',
    evaluate: (ctx) => ({
      earned: ctx.goodOrEasyCount >= 10,
      progress: `${Math.min(ctx.goodOrEasyCount, 10)}/10`,
    }),
  },
  {
    id: 'specific-clicks',
    name: 'Click Craftsman',
    description: '5 insights rated specific by the AI Click Critic',
    iconKind: 'rare-candy',
    shape: 'round',
    evaluate: (ctx) => ({
      earned: ctx.specificClickCount >= 5,
      progress: `${Math.min(ctx.specificClickCount, 5)}/5`,
    }),
  },
  {
    id: 'shiny-redemption',
    name: 'Shiny Redemption',
    description: 'Re-solve a previously failed problem solo',
    iconKind: 'rare-candy',
    shape: 'diamond',
    evaluate: (ctx) => ({
      earned: ctx.redemptionProblemIds.size >= 1,
      progress: `${ctx.redemptionProblemIds.size} redeemed`,
    }),
  },
  {
    id: 'weekly-target',
    name: 'Weekly Catcher',
    description: `Complete ${GAME_CONFIG.weeklyReviewTarget} reviews in a week`,
    iconKind: 'poke-ball',
    shape: 'hex',
    evaluate: (ctx) => ({
      earned: ctx.weeklyReviewsCount >= GAME_CONFIG.weeklyReviewTarget,
      progress: `${Math.min(ctx.weeklyReviewsCount, GAME_CONFIG.weeklyReviewTarget)}/${GAME_CONFIG.weeklyReviewTarget}`,
    }),
  },
  {
    id: 'final-evolution',
    name: 'Final Evolution',
    description: `Reach Mastery ${GAME_CONFIG.mastery.stageThresholds.stage3}+ to unlock Stage 3`,
    iconKind: 'master-ball',
    shape: 'round',
    evaluate: (ctx) => ({
      earned: ctx.masteryScore >= GAME_CONFIG.mastery.stageThresholds.stage3,
      progress: `${ctx.masteryScore}/${GAME_CONFIG.mastery.stageThresholds.stage3}`,
    }),
  },
  {
    id: 'stuck-observer',
    name: 'Bug Tracker',
    description: 'Timestamp 5 stuck moments with reflection notes',
    iconKind: 'poke-ball',
    shape: 'diamond',
    evaluate: (ctx) => ({
      earned: ctx.stuckNotesCount >= 5,
      progress: `${Math.min(ctx.stuckNotesCount, 5)}/5`,
    }),
  },
  {
    id: 'pattern-polymath',
    name: 'Dex Explorer',
    description: 'Practice across 5 distinct algorithmic patterns',
    iconKind: 'rare-candy',
    shape: 'hex',
    evaluate: (ctx) => ({
      earned: ctx.uniquePatternsCount >= 5,
      progress: `${Math.min(ctx.uniquePatternsCount, 5)}/5`,
    }),
  },
]

export function isFailedOutcome(outcome: Outcome): boolean {
  return outcome === 'saw_solution' || outcome === 'gave_up'
}

export function findRedemptionProblemIds(attempts: Attempt[]): Set<number> {
  const byProblem = new Map<number, Attempt[]>()
  for (const a of attempts) {
    const arr = byProblem.get(a.problem_id) ?? []
    arr.push(a)
    byProblem.set(a.problem_id, arr)
  }
  const redeemed = new Set<number>()
  for (const [problemId, list] of byProblem.entries()) {
    const sorted = [...list].sort(
      (a, b) => new Date(a.started_at).getTime() - new Date(b.started_at).getTime()
    )
    let sawFailure = false
    for (const item of sorted) {
      if (isFailedOutcome(item.outcome) || item.outcome === 'hint') {
        sawFailure = true
      } else if (sawFailure && item.outcome === 'solo') {
        redeemed.add(problemId)
      }
    }
  }
  return redeemed
}

export function computeBestPatternSoloStreak(attempts: Attempt[]): {
  pattern: string
  streak: number
} {
  const ordered = [...attempts].sort(
    (a, b) => new Date(a.started_at).getTime() - new Date(b.started_at).getTime()
  )
  const current = new Map<string, number>()
  let best = { pattern: '', streak: 0 }

  for (const a of ordered) {
    for (const pat of a.patterns) {
      const next = a.outcome === 'solo' ? (current.get(pat) ?? 0) + 1 : 0
      current.set(pat, next)
      if (next > best.streak) {
        best = { pattern: pat, streak: next }
      }
    }
  }
  return best
}

export function xpRequiredForLevel(level: number): number {
  if (level <= 1) return 0
  return Math.round(60 * (level - 1) * level * 0.5)
}

export function getLevelInfo(totalXp: number) {
  let level = 1
  while (totalXp >= xpRequiredForLevel(level + 1)) {
    level++
  }
  const floorXp = xpRequiredForLevel(level)
  const nextXp = xpRequiredForLevel(level + 1)
  const intoLevelXp = Math.max(0, totalXp - floorXp)
  const spanXp = Math.max(1, nextXp - floorXp)
  return {
    level,
    totalXp,
    intoLevelXp,
    spanXp,
    progressPct: Math.min(100, Math.round((intoLevelXp / spanXp) * 100)),
  }
}

export function getEvolutionStage(masteryScore: number): EvolutionStage {
  if (masteryScore >= GAME_CONFIG.mastery.stageThresholds.stage3) return 3
  if (masteryScore >= GAME_CONFIG.mastery.stageThresholds.stage2) return 2
  return 1
}

export function getEvolutionDescriptor(theme: Theme, stage: EvolutionStage) {
  return GAME_CONFIG.evolutionLines[theme][stage]
}

export function computeAttemptXpDelta(attempt: {
  difficulty: string
  click: string
  aiSpecific?: boolean
  isRedemption?: boolean
}): number {
  const hasRealClick = attempt.click.trim().length >= GAME_CONFIG.xp.minClickLengthForXp
  const isEasy = attempt.difficulty.trim().toLowerCase() === 'easy'
  let xp = 0

  if (hasRealClick && (!isEasy || !GAME_CONFIG.xp.easyProblemRequiresSpecificOrReview || attempt.aiSpecific)) {
    xp += GAME_CONFIG.xp.substantiveClick
  }
  if (attempt.aiSpecific) {
    xp += GAME_CONFIG.xp.aiSpecificClickBonus
  }
  if (attempt.isRedemption) {
    xp += GAME_CONFIG.xp.blindRedemption
  }
  return xp
}

export function computeReviewXpDelta(rating: ReviewRating): number {
  let xp = GAME_CONFIG.xp.reviewComplete
  if (rating === 'good') xp += GAME_CONFIG.xp.ratingGoodBonus
  else if (rating === 'easy') xp += GAME_CONFIG.xp.ratingEasyBonus
  return xp
}

export interface ComputedTrainerProgress {
  trainerIdNo: string
  masteryScore: number
  soloRate: number
  reviewSuccessRate: number
  stage: EvolutionStage
  level: number
  totalXp: number
  intoLevelXp: number
  spanXp: number
  progressPct: number
  badges: BadgeStatus[]
  redemptionProblemIds: Set<number>
  weeklyReviewsCount: number
}

export function computeTrainerProgress(input: GameProgressInput): ComputedTrainerProgress {
  const { attempts, reviewCards, extraReviewBonusXp, goodOrEasyCount, weeklyReviewsCount } = input

  // Mastery score over last N attempts + review success rate
  const recent = [...attempts]
    .sort((a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime())
    .slice(0, GAME_CONFIG.mastery.recentAttemptsWindow)

  const soloCount = recent.filter((a) => a.outcome === 'solo').length
  const soloRate = recent.length > 0 ? soloCount / recent.length : 0

  const reviewedCards = reviewCards.filter((c) => c.repetitions > 0 || c.last_reviewed_at !== null)
  const successCards = reviewedCards.filter((c) => c.last_result !== 'again').length
  const reviewSuccessRate = reviewedCards.length > 0 ? successCards / reviewedCards.length : 0

  const rawMastery =
    reviewedCards.length > 0
      ? (soloRate * GAME_CONFIG.mastery.soloWeight +
          reviewSuccessRate * GAME_CONFIG.mastery.reviewSuccessWeight) *
        100
      : soloRate * GAME_CONFIG.mastery.soloWeight * 100

  const masteryScore = Math.max(0, Math.min(100, Math.round(rawMastery)))
  const stage = getEvolutionStage(masteryScore)

  const redemptionProblemIds = findRedemptionProblemIds(attempts)
  const bestPatternSoloStreak = computeBestPatternSoloStreak(attempts)

  let specificClickCount = 0
  let totalXp = extraReviewBonusXp

  for (const a of attempts) {
    const aiSpecific = Boolean(a.analyses?.some((an) => an.result.click_quality?.specific))
    if (aiSpecific) specificClickCount++
    totalXp += computeAttemptXpDelta({
      difficulty: a.problem.difficulty,
      click: a.click,
      aiSpecific,
      isRedemption: false,
    })
  }
  totalXp += redemptionProblemIds.size * GAME_CONFIG.xp.blindRedemption

  // Floor review XP from server-tracked repetitions in case localStorage was cleared
  const serverReviewReps = reviewCards.reduce((acc, c) => acc + c.repetitions, 0)
  const serverFloorReviewXp = serverReviewReps * GAME_CONFIG.xp.reviewComplete
  const syncedBonusXp = Math.max(extraReviewBonusXp, serverFloorReviewXp)
  totalXp = totalXp - extraReviewBonusXp + syncedBonusXp

  // Also ensure server-side successful reviews count toward Good/Easy badge floor
  const effectiveGoodOrEasy = Math.max(goodOrEasyCount, successCards)

  const lvlInfo = getLevelInfo(totalXp)

  const ctx: BadgeContext = {
    attempts,
    reviewCards,
    masteryScore,
    goodOrEasyCount: effectiveGoodOrEasy,
    weeklyReviewsCount: Math.max(weeklyReviewsCount, recentWeeklyReviewsFromCards(reviewCards)),
    redemptionProblemIds,
    specificClickCount,
    bestPatternSoloStreak,
    stuckNotesCount: attempts.reduce(
      (sum, a) => sum + a.stuck_events.filter((s) => s.note.trim().length > 0).length,
      0
    ),
    uniquePatternsCount: new Set(attempts.flatMap((a) => a.patterns.map((p) => p.toLowerCase()))).size,
  }

  const badges: BadgeStatus[] = BADGE_RULES.map((rule) => {
    const res = rule.evaluate(ctx)
    return {
      id: rule.id,
      name: rule.name,
      description: rule.description,
      iconKind: rule.iconKind,
      shape: rule.shape,
      earned: res.earned,
      progress: res.progress,
    }
  })

  const seed = Math.imul((attempts[0]?.id ?? 42) + 137, 2654435761) >>> 0
  const trainerIdNo = String(seed % 100000).padStart(5, '0')

  return {
    trainerIdNo,
    masteryScore,
    soloRate,
    reviewSuccessRate,
    stage,
    ...lvlInfo,
    badges,
    redemptionProblemIds,
    weeklyReviewsCount: ctx.weeklyReviewsCount,
  }
}

function recentWeeklyReviewsFromCards(cards: ReviewCard[]): number {
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000
  return cards.filter(
    (c) => c.last_reviewed_at && new Date(c.last_reviewed_at).getTime() >= cutoff
  ).length
}
