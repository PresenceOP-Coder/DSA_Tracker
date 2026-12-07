export type Outcome = 'solo' | 'hint' | 'saw_solution' | 'gave_up'

export const OUTCOMES: { value: Outcome; label: string; short: string }[] = [
  { value: 'solo', label: 'Solved alone', short: 'Solo' },
  { value: 'hint', label: 'Solved with hint', short: 'Hint' },
  { value: 'saw_solution', label: 'Saw solution', short: 'Solution' },
  { value: 'gave_up', label: 'Gave up', short: 'Gave up' },
]

export const DIFFICULTIES = ['Easy', 'Medium', 'Hard'] as const

export const MISTAKE_TAXONOMY = [
  'Misread constraints or problem statement',
  'Wrong pattern or approach',
  'Missed edge case',
  'Implementation bug',
  'Wrong complexity estimate',
  'Gave up too early',
  "Knowledge gap (didn't know the technique)",
] as const

export interface Problem {
  id: number
  platform: string
  title: string
  url: string
  difficulty: string
  created_at: string
}

export interface StuckEvent {
  id?: number
  attempt_id?: number
  at_sec: number
  note: string
}

export interface Attempt {
  id: number
  problem_id: number
  problem: Problem
  started_at: string
  duration_sec: number | null
  outcome: Outcome
  first_instinct: string
  stuck_reason: string
  click: string
  mistake_type: string
  confidence: number | null
  failed_code: string
  final_code: string
  notes: string
  patterns: string[]
  stuck_events: StuckEvent[]
}

export interface CreateAttemptPayload {
  platform: string
  title: string
  url: string
  difficulty: string
  started_at?: string
  duration_sec: number | null
  outcome: Outcome
  first_instinct: string
  stuck_reason: string
  click: string
  mistake_type: string
  confidence: number | null
  failed_code: string
  final_code: string
  notes: string
  patterns: string[]
  stuck_events: StuckEvent[]
}

export interface UpdateAttemptPayload {
  platform?: string
  title?: string
  url?: string
  difficulty?: string
  duration_sec?: number | null
  outcome?: Outcome
  first_instinct?: string
  stuck_reason?: string
  click?: string
  mistake_type?: string
  confidence?: number | null
  failed_code?: string
  final_code?: string
  notes?: string
  patterns?: string[]
}

export interface ParsedMeta {
  platform: string
  title: string
  url: string
  difficulty: string
  suggested_tags: string[]
}

export interface AttemptFilters {
  q?: string
  pattern?: string
  mistake_type?: string
  outcome?: string
  difficulty?: string
}

export function formatDuration(totalSec: number | null | undefined): string {
  if (totalSec === null || totalSec === undefined || totalSec < 0) return '—'
  const hrs = Math.floor(totalSec / 3600)
  const mins = Math.floor((totalSec % 3600) / 60)
  const secs = totalSec % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  if (hrs > 0) return `${hrs}:${pad(mins)}:${pad(secs)}`
  return `${pad(mins)}:${pad(secs)}`
}

export function outcomeLabel(outcome: Outcome): string {
  return OUTCOMES.find((o) => o.value === outcome)?.label ?? outcome
}
