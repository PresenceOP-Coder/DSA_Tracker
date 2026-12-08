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
  hint_level?: number
  patterns: string[]
  stuck_events: StuckEvent[]
  analyses?: AIAnalysis[]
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
  hint_level?: number
  patterns: string[]
  stuck_events: StuckEvent[]
  analyses?: AIAnalysis[]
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

export type ReviewRating = 'again' | 'hard' | 'good' | 'easy'

export interface ReviewIntervals {
  again_days: number
  hard_days: number
  good_days: number
  easy_days: number
}

export interface ReviewCard {
  id: number
  attempt_id: number
  due_at: string
  interval_days: number
  ease: number
  repetitions: number
  last_result: string
  last_reviewed_at: string | null
  resolve_blind: boolean
  next_intervals: ReviewIntervals
  attempt: Attempt
}

export interface DueReviewsResponse {
  cards: ReviewCard[]
  due_count: number
  total_cards: number
  next_due_at: string | null
}

export interface ProblemPrefill {
  url: string
  title: string
  platform: string
  difficulty: string
}

export function formatIntervalDays(days: number): string {
  if (days < 1) {
    const hours = Math.max(1, Math.round(days * 24))
    return `${hours}h`
  }
  const rounded = Math.round(days * 10) / 10
  return `${rounded}d`
}

export interface InsightsSummary {
  total_attempts: number
  total_problems: number
  solo_count: number
  hint_count: number
  saw_solution_count: number
  gave_up_count: number
  solo_rate: number
  avg_duration_sec: number | null
  avg_first_stuck_sec: number | null
  avg_duration_when_stuck_sec: number | null
}

export interface MistakeStat {
  mistake_type: string
  count: number
  percentage: number
}

export interface MonthlyMistakeStat {
  month: string
  mistake_type: string
  count: number
}

export interface PatternStat {
  pattern: string
  total: number
  solo_count: number
  hint_count: number
  saw_solution_count: number
  gave_up_count: number
  solo_rate: number
  avg_duration_sec: number | null
  review_total: number
  review_fail_count: number
  review_fail_rate: number
}

export interface StruggleProblem {
  problem_id: number
  title: string
  platform: string
  difficulty: string
  url: string
  total_attempts: number
  non_solo_attempts: number
  latest_mistake: string
}

export interface MiscalibratedAttempt {
  attempt_id: number
  problem_title: string
  outcome: Outcome
  confidence: number
  mistake_type: string
  click: string
  started_at: string
}

export interface AttemptSnippet {
  attempt_id: number
  problem_title: string
  click: string
  started_at: string
}

export interface SameMistakeCluster {
  mistake_type: string
  pattern: string
  count: number
  examples: AttemptSnippet[]
}

export interface InsightsReport {
  summary: InsightsSummary
  mistakes: MistakeStat[]
  mistakes_by_month: MonthlyMistakeStat[]
  patterns: PatternStat[]
  repeat_struggle_problems: StruggleProblem[]
  miscalibrated: MiscalibratedAttempt[]
  same_mistake_again: SameMistakeCluster[]
}

export const BUG_CLASSES = [
  'off_by_one',
  'wrong_init',
  'mutation_during_iteration',
  'missed_edge_case',
  'wrong_data_structure',
  'logic_error',
  'none',
] as const

export interface ClickQuality {
  specific: boolean
  feedback: string
}

export interface AttemptAnalysisResult {
  suggested_mistake_type: string
  root_cause: string
  bug_class: string
  click_quality: ClickQuality
  failing_input: string | null
  confidence: number
  prompt_version?: string
}

export interface AnalysisVerdict {
  status: 'confirmed' | 'overridden'
  mistake_type?: string
  bug_class?: string
  note?: string
  apply_to_attempt?: boolean
  decided_at: string
}

export interface AIAnalysis {
  id: number
  attempt_id: number | null
  kind: string
  result: AttemptAnalysisResult
  model: string
  user_verdict: AnalysisVerdict | null
  created_at: string
}

export interface VerdictPayload {
  status: 'confirmed' | 'overridden'
  mistake_type?: string
  bug_class?: string
  note?: string
  apply_to_attempt?: boolean
}

export interface HealthStatus {
  status: string
  ai_enabled: boolean
  ai_model?: string
  auth_enabled?: boolean
}

export interface AppConfig {
  auth_enabled: boolean
  supabase_url: string
  supabase_anon_key: string
  ai_enabled: boolean
}

export type AIProvider = 'anthropic' | 'openai' | 'gemini'

export interface AISettingsStatus {
  configured: boolean
  source: 'user' | 'server' | 'none'
  provider: AIProvider
  model: string
  masked_key: string
}

export interface SimilarAttempt {
  attempt_id: number
  problem_title: string
  outcome: Outcome
  mistake_type: string
  click: string
  stuck_reason: string
  patterns: string[]
  score: number
  reasons: string[]
  started_at: string
}

export interface SimilarSearchPayload {
  click: string
  stuck_reason: string
  first_instinct: string
  mistake_type: string
  patterns: string[]
  exclude_id?: number
}

export interface ReportExampleAttempt {
  id: number
  title: string
}

export interface ReportRecurringMistake {
  mistake_type: string
  explanation: string
  example_attempts: ReportExampleAttempt[]
}

export interface ReportWeakPattern {
  pattern: string
  diagnosis: string
}

export interface ReportPracticeSuggestion {
  focus_area: string
  action: string
  goal: string
}

export interface AggregateReportResult {
  summary: string
  top_recurring_mistakes: ReportRecurringMistake[]
  weak_patterns: ReportWeakPattern[]
  practice_recommendations: ReportPracticeSuggestion[]
  prompt_version?: string
}

export interface AggregateReport {
  id: number
  kind: string
  result: AggregateReportResult
  model: string
  created_at: string
}

export interface HintRequestPayload {
  title: string
  url: string
  difficulty: string
  first_instinct: string
  stuck_reason: string
  level: 1 | 2 | 3
  previous_hints: string[]
}

export interface HintResponse {
  level: number
  label: string
  hint: string
  model: string
}

