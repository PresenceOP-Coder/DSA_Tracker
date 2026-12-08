import type {
  AIAnalysis,
  AIProvider,
  AISettingsStatus,
  AggregateReport,
  AppConfig,
  Attempt,
  AttemptFilters,
  CreateAttemptPayload,
  DueReviewsResponse,
  HealthStatus,
  HintRequestPayload,
  HintResponse,
  InsightsReport,
  ParsedMeta,
  ReviewCard,
  ReviewRating,
  SimilarAttempt,
  SimilarSearchPayload,
  UpdateAttemptPayload,
  VerdictPayload,
} from './types'

let tokenProvider: (() => Promise<string | null>) | null = null

export function setAuthTokenProvider(provider: (() => Promise<string | null>) | null) {
  tokenProvider = provider
}

async function request<T>(input: RequestInfo, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string> | undefined) ?? {}),
  }

  if (tokenProvider) {
    const token = await tokenProvider()
    if (token) {
      headers.Authorization = `Bearer ${token}`
    }
  }

  const res = await fetch(input, {
    ...init,
    headers,
  })
  if (!res.ok) {
    let msg = `Request failed (${res.status})`
    try {
      const body = (await res.json()) as { error?: string }
      if (body.error) msg = body.error
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(msg)
  }
  if (res.status === 204) {
    return undefined as T
  }
  return (await res.json()) as T
}

export async function parseMetaURL(url: string): Promise<ParsedMeta> {
  const params = new URLSearchParams({ url })
  return request<ParsedMeta>(`/api/meta/parse?${params.toString()}`)
}

export async function listPatterns(): Promise<string[]> {
  const data = await request<{ patterns: string[] }>('/api/patterns')
  return data.patterns
}

export async function createAttempt(payload: CreateAttemptPayload): Promise<Attempt> {
  return request<Attempt>('/api/attempts', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function listAttempts(filters: AttemptFilters = {}): Promise<Attempt[]> {
  const params = new URLSearchParams()
  if (filters.q) params.set('q', filters.q)
  if (filters.pattern) params.set('pattern', filters.pattern)
  if (filters.mistake_type) params.set('mistake_type', filters.mistake_type)
  if (filters.outcome) params.set('outcome', filters.outcome)
  if (filters.difficulty) params.set('difficulty', filters.difficulty)
  const qs = params.toString()
  const data = await request<{ attempts: Attempt[] }>(`/api/attempts${qs ? `?${qs}` : ''}`)
  return data.attempts
}

export async function getAttempt(id: number): Promise<Attempt> {
  return request<Attempt>(`/api/attempts/${id}`)
}

export async function updateAttempt(id: number, payload: UpdateAttemptPayload): Promise<Attempt> {
  return request<Attempt>(`/api/attempts/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export async function deleteAttempt(id: number): Promise<void> {
  return request<void>(`/api/attempts/${id}`, {
    method: 'DELETE',
  })
}

export async function getDueReviews(all = false): Promise<DueReviewsResponse> {
  const qs = all ? '?all=true' : ''
  return request<DueReviewsResponse>(`/api/reviews/due${qs}`)
}

export async function answerReview(id: number, rating: ReviewRating): Promise<ReviewCard> {
  return request<ReviewCard>(`/api/reviews/${id}/answer`, {
    method: 'POST',
    body: JSON.stringify({ rating }),
  })
}

export async function getInsights(): Promise<InsightsReport> {
  return request<InsightsReport>('/api/insights')
}

export async function getHealth(): Promise<HealthStatus> {
  return request<HealthStatus>('/api/health')
}

export async function getAppConfig(): Promise<AppConfig> {
  return request<AppConfig>('/api/config')
}

export async function analyzeAttempt(id: number): Promise<AIAnalysis> {
  return request<AIAnalysis>(`/api/attempts/${id}/analyze`, {
    method: 'POST',
  })
}

export async function submitAnalysisVerdict(
  analysisId: number,
  payload: VerdictPayload
): Promise<AIAnalysis> {
  return request<AIAnalysis>(`/api/analyses/${analysisId}/verdict`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function getSimilarForAttempt(attemptId: number): Promise<SimilarAttempt[]> {
  const data = await request<{ similar: SimilarAttempt[] }>(`/api/attempts/${attemptId}/similar`)
  return data.similar
}

export async function findSimilarAttempts(
  payload: SimilarSearchPayload
): Promise<SimilarAttempt[]> {
  const data = await request<{ similar: SimilarAttempt[] }>('/api/similar', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return data.similar
}

export async function getLatestReport(): Promise<AggregateReport | null> {
  const data = await request<{ report: AggregateReport | null }>('/api/reports/latest')
  return data.report
}

export async function generateReport(): Promise<AggregateReport> {
  return request<AggregateReport>('/api/reports', {
    method: 'POST',
  })
}

export async function requestHint(payload: HintRequestPayload): Promise<HintResponse> {
  return request<HintResponse>('/api/hints', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function getAISettings(): Promise<AISettingsStatus> {
  return request<AISettingsStatus>('/api/settings/ai')
}

export async function saveAISettings(payload: {
  provider: AIProvider
  api_key: string
  model: string
}): Promise<AISettingsStatus> {
  return request<AISettingsStatus>('/api/settings/ai', {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
}

export async function deleteAISettings(): Promise<AISettingsStatus> {
  return request<AISettingsStatus>('/api/settings/ai', {
    method: 'DELETE',
  })
}
