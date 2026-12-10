import { useEffect, useRef, useState } from 'react'
import { Check, History, Link2, Plus, Sparkles, Zap } from 'lucide-react'
import { createAttempt, findSimilarAttempts, listPatterns, parseMetaURL } from '../api'
import { BattleOutcomeMenu } from '../components/BattleOutcomeMenu'
import { HintLadder } from '../components/HintLadder'
import { PageHeroBanner } from '../components/PageHeroBanner'
import { PokeDivider } from '../components/PokeDivider'
import { TimerBar } from '../components/TimerBar'
import { MistakeTypeChip, PatternTypeChip } from '../components/TypeChip'
import { getThemedCopy, type Theme } from '../theme/copy'
import type { EffectsLevel } from '../theme/effects'
import { launchSaveFlight } from '../theme/flight'
import { computeAttemptXpDelta, isFailedOutcome, type EvolutionStage } from '../theme/gameConfig'
import { emitXpGain } from '../theme/trainerState'
import {
  DIFFICULTIES,
  MISTAKE_TAXONOMY,
  type Attempt,
  type HintResponse,
  type Outcome,
  type ProblemPrefill,
  type SimilarAttempt,
  type StuckEvent,
} from '../types'

const DRAFT_STORAGE_KEY = 'dsa_journal_draft_v1'

interface DraftState {
  quickMode: boolean
  url: string
  platform: string
  title: string
  difficulty: string
  outcome: Outcome
  firstInstinct: string
  stuckReason: string
  click: string
  mistakeType: string
  confidence: number | null
  patterns: string[]
  failedCode: string
  finalCode: string
  notes: string
  hintLevel: number
  hints: HintResponse[]
  stuckEvents: StuckEvent[]
  elapsedBaseSec: number
  runningSinceMs: number | null
  startedAtISO: string | null
}

const DEFAULT_DRAFT: DraftState = {
  quickMode: false,
  url: '',
  platform: '',
  title: '',
  difficulty: '',
  outcome: 'solo',
  firstInstinct: '',
  stuckReason: '',
  click: '',
  mistakeType: '',
  confidence: null,
  patterns: [],
  failedCode: '',
  finalCode: '',
  notes: '',
  hintLevel: 0,
  hints: [],
  stuckEvents: [],
  elapsedBaseSec: 0,
  runningSinceMs: null,
  startedAtISO: null,
}

function loadDraft(): DraftState {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY)
    if (!raw) return DEFAULT_DRAFT
    return { ...DEFAULT_DRAFT, ...(JSON.parse(raw) as Partial<DraftState>) }
  } catch {
    return DEFAULT_DRAFT
  }
}

interface LogAttemptPageProps {
  prefill: ProblemPrefill | null
  attempts?: Attempt[]
  refreshToken?: number
  theme: Theme
  effects: EffectsLevel
  stage?: EvolutionStage
  flavorText: boolean
  onPrefillConsumed: () => void
  onCreated: (attempt: Attempt) => void
}

export function LogAttemptPage({
  prefill,
  attempts = [],
  refreshToken,
  theme,
  effects,
  stage = 3,
  flavorText,
  onPrefillConsumed,
  onCreated,
}: LogAttemptPageProps) {
  const copy = getThemedCopy(theme)
  const saveBtnRef = useRef<HTMLButtonElement>(null)
  const lastRawUrlRef = useRef('')
  const lastNormUrlRef = useRef('')
  const inFlightUrlRef = useRef('')
  const [draft, setDraft] = useState<DraftState>(loadDraft)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [knownPatterns, setKnownPatterns] = useState<string[]>([])
  const [suggestedTags, setSuggestedTags] = useState<string[]>([])
  const [patternInput, setPatternInput] = useState('')
  const [parsingURL, setParsingURL] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedBanner, setSavedBanner] = useState<string | null>(null)
  const [similarMatches, setSimilarMatches] = useState<SimilarAttempt[]>([])

  useEffect(() => {
    const hasSignal =
      draft.click.trim().length >= 8 ||
      draft.stuckReason.trim().length >= 8 ||
      (draft.mistakeType !== '' && draft.patterns.length > 0)
    if (!hasSignal) {
      setSimilarMatches([])
      return
    }
    const id = window.setTimeout(() => {
      findSimilarAttempts({
        click: draft.click,
        stuck_reason: draft.stuckReason,
        first_instinct: draft.firstInstinct,
        mistake_type: draft.mistakeType,
        patterns: draft.patterns,
      })
        .then((list) => setSimilarMatches(list.slice(0, 3)))
        .catch(() => {})
    }, 400)
    return () => window.clearTimeout(id)
  }, [draft.click, draft.stuckReason, draft.firstInstinct, draft.mistakeType, draft.patterns])

  useEffect(() => {
    if (!prefill) return
    const now = Date.now()
    setNowMs(now)
    setDraft((prev) => ({
      ...DEFAULT_DRAFT,
      quickMode: prev.quickMode,
      url: prefill.url,
      title: prefill.title,
      platform: prefill.platform,
      difficulty: prefill.difficulty,
      runningSinceMs: now,
      startedAtISO: new Date(now).toISOString(),
    }))
    setSavedBanner(`Re-solving "${prefill.title}" blind — timer started.`)
    setError(null)
    onPrefillConsumed()
  }, [prefill, onPrefillConsumed])

  useEffect(() => {
    listPatterns()
      .then(setKnownPatterns)
      .catch(() => {})
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft))
    } catch {
      // ignore storage quota errors
    }
  }, [draft])

  useEffect(() => {
    if (draft.runningSinceMs === null) return
    const id = window.setInterval(() => setNowMs(Date.now()), 500)
    return () => window.clearInterval(id)
  }, [draft.runningSinceMs])

  const elapsedSec =
    draft.elapsedBaseSec +
    (draft.runningSinceMs !== null
      ? Math.max(0, Math.floor((nowMs - draft.runningSinceMs) / 1000))
      : 0)

  const toggleTimer = () => {
    const now = Date.now()
    setNowMs(now)
    setDraft((prev) => {
      if (prev.runningSinceMs !== null) {
        const extra = Math.max(0, Math.floor((now - prev.runningSinceMs) / 1000))
        return {
          ...prev,
          elapsedBaseSec: prev.elapsedBaseSec + extra,
          runningSinceMs: null,
        }
      }
      return {
        ...prev,
        runningSinceMs: now,
        startedAtISO: prev.startedAtISO ?? new Date(now).toISOString(),
      }
    })
  }

  const resetTimer = () => {
    setDraft((prev) => ({
      ...prev,
      elapsedBaseSec: 0,
      runningSinceMs: null,
      startedAtISO: null,
      stuckEvents: [],
    }))
  }

  const setElapsedManual = (sec: number) => {
    const now = Date.now()
    setNowMs(now)
    setDraft((prev) => ({
      ...prev,
      elapsedBaseSec: sec,
      runningSinceMs: prev.runningSinceMs !== null ? now : null,
    }))
  }

  const handleParseURL = async (urlToParse: string, force = false) => {
    const trimmed = urlToParse.trim()
    if (!trimmed) return
    if (trimmed === inFlightUrlRef.current) return
    if (!force && (trimmed === lastRawUrlRef.current || trimmed === lastNormUrlRef.current)) return

    inFlightUrlRef.current = trimmed
    setParsingURL(true)
    try {
      const meta = await parseMetaURL(trimmed)
      lastRawUrlRef.current = trimmed
      lastNormUrlRef.current = (meta.url || trimmed).trim()
      setDraft((prev) => ({
        ...prev,
        url: meta.url || prev.url,
        platform: meta.platform || '',
        title: meta.title || (force ? '' : prev.title),
        difficulty: meta.difficulty || '',
      }))
      setSuggestedTags(meta.suggested_tags ?? [])
    } catch {
      // non-fatal if metadata lookup fails
    } finally {
      if (inFlightUrlRef.current === trimmed) {
        inFlightUrlRef.current = ''
      }
      setParsingURL(false)
    }
  }

  const addPattern = (raw: string) => {
    const name = raw.trim()
    if (!name) return
    setDraft((prev) => {
      if (prev.patterns.some((p) => p.toLowerCase() === name.toLowerCase())) {
        return prev
      }
      return { ...prev, patterns: [...prev.patterns, name] }
    })
    setPatternInput('')
  }

  const removePattern = (name: string) => {
    setDraft((prev) => ({
      ...prev,
      patterns: prev.patterns.filter((p) => p !== name),
    }))
  }

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault()
    setError(null)
    setSavedBanner(null)

    if (!draft.title.trim() && !draft.url.trim()) {
      setError('Enter a problem title or paste a problem URL.')
      return
    }
    if (!draft.click.trim()) {
      setError('Write "The click" — the one-sentence insight that unlocked the problem.')
      return
    }

    setSubmitting(true)
    try {
      const duration = elapsedSec > 0 ? elapsedSec : null
      const created = await createAttempt({
        platform: draft.platform.trim(),
        title: draft.title.trim(),
        url: draft.url.trim(),
        difficulty: draft.difficulty,
        started_at: draft.startedAtISO ?? undefined,
        duration_sec: duration,
        outcome: draft.outcome,
        first_instinct: draft.firstInstinct.trim(),
        stuck_reason: draft.stuckReason.trim(),
        click: draft.click.trim(),
        mistake_type: draft.mistakeType,
        confidence: draft.confidence,
        failed_code: draft.failedCode,
        final_code: draft.finalCode,
        notes: draft.notes.trim(),
        hint_level: draft.hintLevel,
        patterns: draft.patterns,
        stuck_events: draft.stuckEvents,
      })

      const hadPriorFailure =
        created.outcome === 'solo' &&
        attempts.some(
          (a) =>
            a.problem_id === created.problem_id &&
            (isFailedOutcome(a.outcome) || a.outcome === 'hint')
        )
      const xpEarned = computeAttemptXpDelta({
        difficulty: created.problem.difficulty,
        click: created.click,
        aiSpecific: false,
        isRedemption: hadPriorFailure,
      })
      if (xpEarned > 0) {
        emitXpGain(xpEarned, hadPriorFailure ? 'Blind redemption!' : 'Specific click logged')
      }

      setDraft({ ...DEFAULT_DRAFT, quickMode: draft.quickMode })
      lastRawUrlRef.current = ''
      lastNormUrlRef.current = ''
      setSuggestedTags([])
      setSimilarMatches([])
      setSavedBanner(`Logged "${created.problem.title}". Review card scheduled for tomorrow.`)
      listPatterns()
        .then(setKnownPatterns)
        .catch(() => {})
      const targetEl = document.querySelector<HTMLElement>('[data-review-nav="true"]')
      launchSaveFlight(saveBtnRef.current, targetEl, theme, effects, created.outcome)
      onCreated(created)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save attempt')
    } finally {
      setSubmitting(false)
    }
  }

  const patternSuggestions = knownPatterns
    .filter(
      (p) =>
        !draft.patterns.some((sel) => sel.toLowerCase() === p.toLowerCase()) &&
        (patternInput.trim() === '' || p.toLowerCase().includes(patternInput.toLowerCase()))
    )
    .slice(0, 8)

  const isTimerRunning = draft.runningSinceMs !== null

  return (
    <div className="page-container">
      <PageHeroBanner
        title={flavorText ? 'Log an encounter' : 'Log an attempt'}
        subtitle={copy.logSubtitle}
        theme={theme}
        stage={stage}
        actions={
          <button
            type="button"
            className={`mode-toggle ${draft.quickMode ? 'active' : ''}`}
            onClick={() => setDraft((prev) => ({ ...prev, quickMode: !prev.quickMode }))}
            title="Quick mode asks only for outcome, click, and mistake type"
          >
            <Zap size={14} />
            Quick mode: {draft.quickMode ? 'On' : 'Off'}
          </button>
        }
      />

      {savedBanner && (
        <div className="banner banner-success" role="status" style={{ marginTop: 18 }}>
          <Check size={16} />
          <span>{savedBanner}</span>
        </div>
      )}

      {error && (
        <div className="banner banner-error" role="alert" style={{ marginTop: 18 }}>
          <span>{error}</span>
        </div>
      )}

      <PokeDivider label="Encounter log" />

      <div className="asym-layout">
        <div className="asym-main">
          <form
            className="journal-form"
            onSubmit={handleSubmit}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                void handleSubmit()
              }
            }}
          >
            <section className="form-card game-panel has-folder-tab">
              <span className="folder-tab" aria-hidden="true">
                PROBLEM
              </span>
              <div className="field-grid">
                <div className="field field-span-2">
                  <label htmlFor="problem-url" className="label">
                    Problem URL
                  </label>
                  <div className="input-with-btn">
                    <input
                      id="problem-url"
                      type="url"
                      className="input"
                      value={draft.url}
                      onChange={(e) => setDraft((p) => ({ ...p, url: e.target.value }))}
                      onBlur={() => void handleParseURL(draft.url)}
                      placeholder="https://leetcode.com/problems/..."
                    />
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={!draft.url.trim() || parsingURL}
                      onClick={() => void handleParseURL(draft.url, true)}
                    >
                      <Link2 size={14} />
                      {parsingURL ? 'Fetching...' : 'Auto-fill'}
                    </button>
                  </div>
                </div>

                <div className="field field-span-2">
                  <label htmlFor="problem-title" className="label">
                    Problem title <span className="req">*</span>
                  </label>
                  <input
                    id="problem-title"
                    type="text"
                    className="input"
                    value={draft.title}
                    onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
                    placeholder="e.g. 3. Longest Substring Without Repeating Characters"
                  />
                </div>

                {!draft.quickMode && (
                  <>
                    <div className="field">
                      <label htmlFor="problem-platform" className="label">
                        Platform
                      </label>
                      <input
                        id="problem-platform"
                        type="text"
                        className="input"
                        value={draft.platform}
                        onChange={(e) => setDraft((p) => ({ ...p, platform: e.target.value }))}
                        placeholder="LeetCode, Codeforces, CSES..."
                      />
                    </div>

                    <div className="field">
                      <label className="label">Difficulty</label>
                      <div className="pill-group">
                        {DIFFICULTIES.map((diff) => (
                          <button
                            key={diff}
                            type="button"
                            className={`pill ${draft.difficulty === diff ? `pill-selected diff-${diff.toLowerCase()}` : ''}`}
                            onClick={() =>
                              setDraft((p) => ({
                                ...p,
                                difficulty: p.difficulty === diff ? '' : diff,
                              }))
                            }
                          >
                            {diff}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </section>

            <section className="form-card game-panel has-folder-tab key-item-panel">
              <span className="folder-tab folder-tab-key" aria-hidden="true">
                KEY INSIGHT
              </span>
              <div className="field-grid">
                <div className="field field-span-2 click-highlight">
                  <label htmlFor="the-click" className="label label-click">
                    <Sparkles size={14} />
                    The click (key insight in your own words) <span className="req">*</span>
                  </label>
                  <textarea
                    id="the-click"
                    rows={2}
                    className="textarea textarea-click"
                    value={draft.click}
                    onChange={(e) => setDraft((p) => ({ ...p, click: e.target.value }))}
                    placeholder="One crisp sentence you'd want to recall when reviewing this problem in a week..."
                  />
                </div>

                <div className="field field-span-2">
                  <label htmlFor="mistake-type" className="label">
                    Mistake type
                  </label>
                  <div className="mistake-inline-row">
                    <select
                      id="mistake-type"
                      className="select"
                      value={draft.mistakeType}
                      onChange={(e) => setDraft((p) => ({ ...p, mistakeType: e.target.value }))}
                    >
                      <option value="">None / clean solve</option>
                      {MISTAKE_TAXONOMY.map((mt) => (
                        <option key={mt} value={mt}>
                          {mt}
                        </option>
                      ))}
                    </select>
                    <MistakeTypeChip mistakeType={draft.mistakeType} size="sm" />
                  </div>
                </div>

                {!draft.quickMode && (
                  <>
                    <div className="field">
                      <label htmlFor="first-instinct" className="label">
                        First instinct
                      </label>
                      <textarea
                        id="first-instinct"
                        rows={2}
                        className="textarea"
                        value={draft.firstInstinct}
                        onChange={(e) => setDraft((p) => ({ ...p, firstInstinct: e.target.value }))}
                        placeholder="What approach did you try first (1-2 sentences)?"
                      />
                    </div>

                    <div className="field">
                      <label htmlFor="stuck-reason" className="label">
                        Where it broke
                      </label>
                      <textarea
                        id="stuck-reason"
                        rows={2}
                        className="textarea"
                        value={draft.stuckReason}
                        onChange={(e) => setDraft((p) => ({ ...p, stuckReason: e.target.value }))}
                        placeholder="Which constraint, edge case, or transition broke your first idea?"
                      />
                    </div>
                  </>
                )}
              </div>
            </section>

            {!draft.quickMode && (
              <section className="form-card game-panel has-folder-tab">
                <span className="folder-tab" aria-hidden="true">
                  DETAILS
                </span>
                <div className="field-grid">
                  <div className="field field-span-2">
                    <label className="label">Confidence (1 = shaky, 5 = solid)</label>
                    <div className="pill-group">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          className={`pill pill-num ${draft.confidence === n ? 'pill-selected' : ''}`}
                          onClick={() =>
                            setDraft((p) => ({
                              ...p,
                              confidence: p.confidence === n ? null : n,
                            }))
                          }
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="field field-span-2">
                    <label htmlFor="pattern-input" className="label">
                      Pattern tags
                    </label>
                    <div className="tag-editor">
                      <div className="tag-chips">
                        {draft.patterns.map((p) => (
                          <PatternTypeChip
                            key={p}
                            pattern={p}
                            size="md"
                            onRemove={() => removePattern(p)}
                          />
                        ))}
                        <input
                          id="pattern-input"
                          type="text"
                          className="tag-input"
                          value={patternInput}
                          onChange={(e) => setPatternInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ',') {
                              e.preventDefault()
                              addPattern(patternInput)
                            }
                          }}
                          placeholder="Type pattern (e.g. Sliding Window, Monotonic Stack) and press Enter"
                        />
                      </div>
                    </div>

                    {(suggestedTags.length > 0 || patternSuggestions.length > 0) && (
                      <div className="tag-suggestions">
                        {suggestedTags
                          .filter(
                            (t) => !draft.patterns.some((p) => p.toLowerCase() === t.toLowerCase())
                          )
                          .map((t) => (
                            <button
                              key={`sug-${t}`}
                              type="button"
                              className="tag-suggest-btn tag-suggest-remote"
                              onClick={() => addPattern(t)}
                            >
                              <Plus size={11} />
                              {t}
                            </button>
                          ))}
                        {patternSuggestions.map((t) => (
                          <button
                            key={`known-${t}`}
                            type="button"
                            className="tag-suggest-btn"
                            onClick={() => addPattern(t)}
                          >
                            <Plus size={11} />
                            {t}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="field">
                    <label htmlFor="failed-code" className="label">
                      Failed code (optional)
                    </label>
                    <textarea
                      id="failed-code"
                      rows={5}
                      className="textarea code-textarea"
                      value={draft.failedCode}
                      onChange={(e) => setDraft((p) => ({ ...p, failedCode: e.target.value }))}
                      placeholder="Paste the attempt that failed or had the bug..."
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="final-code" className="label">
                      Final code (optional)
                    </label>
                    <textarea
                      id="final-code"
                      rows={5}
                      className="textarea code-textarea"
                      value={draft.finalCode}
                      onChange={(e) => setDraft((p) => ({ ...p, finalCode: e.target.value }))}
                      placeholder="Paste the accepted solution..."
                    />
                  </div>

                  <div className="field field-span-2">
                    <label htmlFor="notes" className="label">
                      Notes (optional)
                    </label>
                    <textarea
                      id="notes"
                      rows={2}
                      className="textarea"
                      value={draft.notes}
                      onChange={(e) => setDraft((p) => ({ ...p, notes: e.target.value }))}
                      placeholder="Any follow-up reminder or complexity note..."
                    />
                  </div>
                </div>
              </section>
            )}

            {similarMatches.length > 0 && (
              <section className="similar-box game-panel" aria-label="Similar past attempts">
                <div className="similar-head">
                  <History size={15} />
                  <span>{copy.similarTitle}</span>
                </div>
                <div className="similar-list">
                  {similarMatches.map((m) => (
                    <div key={m.attempt_id} className="similar-item">
                      <div className="similar-top">
                        <strong>{m.problem_title}</strong>
                        <div className="attempt-meta-inline">
                          {m.mistake_type && <MistakeTypeChip mistakeType={m.mistake_type} size="sm" />}
                          {m.reasons.map((r) => (
                            <span key={r} className="meta-tag">
                              {r}
                            </span>
                          ))}
                        </div>
                      </div>
                      <p className="similar-click">{m.click}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="form-card game-panel has-folder-tab battle-outcome-panel">
              <span className="folder-tab" aria-hidden="true">
                OUTCOME
              </span>
              <div className="field-grid">
                <div className="field field-span-2">
                  <label className="label">
                    Outcome <span className="req">*</span>
                  </label>
                  <BattleOutcomeMenu
                    value={draft.outcome}
                    onChange={(outcome) => setDraft((p) => ({ ...p, outcome }))}
                    flavorText={flavorText}
                  />
                </div>
              </div>

              <div className="form-actions">
                <span className="muted-sm">Tip: Ctrl/Cmd + Enter to save</span>
                <div className="form-actions-right">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => {
                      setDraft({ ...DEFAULT_DRAFT, quickMode: draft.quickMode })
                      lastRawUrlRef.current = ''
                      lastNormUrlRef.current = ''
                      setSuggestedTags([])
                      setError(null)
                    }}
                  >
                    Clear form
                  </button>
                  <button
                    ref={saveBtnRef}
                    type="submit"
                    className="btn btn-primary"
                    disabled={submitting}
                  >
                    {submitting ? 'Saving...' : 'Save attempt'}
                  </button>
                </div>
              </div>
            </section>
          </form>
        </div>

        <aside className="asym-side sticky-col" aria-label="Encounter Pokédex unit">
          <div className="pokedex-device-panel game-panel has-folder-tab">
            <span className="folder-tab" aria-hidden="true">
              POKÉDEX UNIT
            </span>
            <div className="pokedex-bezel">
              <div className="pokedex-hardware">
                <span
                  className={`pokedex-lens pokedex-lens-sm ${isTimerRunning ? 'is-active' : ''}`}
                  aria-hidden="true"
                />
                <div className="pokedex-leds" aria-hidden="true">
                  <span
                    className={`pokedex-led led-red ${draft.stuckEvents.length > 0 ? 'is-on' : ''}`}
                    title="Stuck flag"
                  />
                  <span
                    className={`pokedex-led led-yellow ${draft.hints.length > 0 ? 'is-on' : ''}`}
                    title="Hints active"
                  />
                  <span
                    className={`pokedex-led led-green ${isTimerRunning ? 'is-on' : ''}`}
                    title="Timer active"
                  />
                </div>
              </div>
              <span className="pokedex-unit-tag">SCANNER MK-II</span>
            </div>

            <TimerBar
              embedded
              elapsedSec={elapsedSec}
              isRunning={isTimerRunning}
              stuckEvents={draft.stuckEvents}
              theme={theme}
              stage={stage}
              effects={effects}
              onToggleRun={toggleTimer}
              onReset={resetTimer}
              onSetElapsed={setElapsedManual}
              onAddStuck={(ev) =>
                setDraft((prev) => ({ ...prev, stuckEvents: [...prev.stuckEvents, ev] }))
              }
              onRemoveStuck={(idx) =>
                setDraft((prev) => ({
                  ...prev,
                  stuckEvents: prev.stuckEvents.filter((_, i) => i !== idx),
                }))
              }
            />

            <HintLadder
              embedded
              title={draft.title}
              url={draft.url}
              difficulty={draft.difficulty}
              firstInstinct={draft.firstInstinct}
              stuckReason={draft.stuckReason}
              hints={draft.hints}
              theme={theme}
              effects={effects}
              refreshToken={refreshToken}
              onHintReceived={(h) =>
                setDraft((prev) => ({
                  ...prev,
                  hints: [...prev.hints, h],
                  hintLevel: Math.max(prev.hintLevel, h.level),
                  outcome: prev.outcome === 'solo' ? 'hint' : prev.outcome,
                }))
              }
            />
          </div>
        </aside>
      </div>
    </div>
  )
}
