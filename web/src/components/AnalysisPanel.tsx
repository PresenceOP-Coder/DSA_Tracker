import { useEffect, useState } from 'react'
import { Bot, Check, Edit3, RefreshCw, Sparkles } from 'lucide-react'
import { analyzeAttempt, getAISettings, submitAnalysisVerdict } from '../api'
import type { EffectsLevel } from '../theme/effects'
import { GAME_CONFIG } from '../theme/gameConfig'
import { emitXpGain } from '../theme/trainerState'
import { BattleDialogue, type DialoguePart } from './BattleDialogue'
import { HPBar } from './HPBar'
import { MistakeTypeChip } from './TypeChip'
import {
  BUG_CLASSES,
  MISTAKE_TAXONOMY,
  type AIAnalysis,
  type Attempt,
} from '../types'

interface AnalysisPanelProps {
  attempt: Attempt
  effects?: EffectsLevel
  onUpdated: () => void
}

export function AnalysisPanel({ attempt, effects = 'full', onUpdated }: AnalysisPanelProps) {
  const [aiEnabled, setAiEnabled] = useState<boolean | null>(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [savingVerdict, setSavingVerdict] = useState(false)
  const [overriding, setOverriding] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const latest: AIAnalysis | undefined = attempt.analyses?.[0]

  const [verMistake, setVerMistake] = useState('')
  const [verBugClass, setVerBugClass] = useState('')
  const [verNote, setVerNote] = useState('')
  const [applyToAttempt, setApplyToAttempt] = useState(true)

  useEffect(() => {
    getAISettings()
      .then((s) => {
        setAiEnabled(s.configured)
      })
      .catch(() => setAiEnabled(false))
  }, [attempt.id])

  useEffect(() => {
    setOverriding(false)
    setErr(null)
    if (latest) {
      setVerMistake(latest.user_verdict?.mistake_type || latest.result.suggested_mistake_type)
      setVerBugClass(latest.user_verdict?.bug_class || latest.result.bug_class)
      setVerNote(latest.user_verdict?.note || '')
    }
  }, [attempt.id, latest?.id])

  const handleAnalyze = async () => {
    setAnalyzing(true)
    setErr(null)
    const wasSpecific = Boolean(latest?.result.click_quality?.specific)
    try {
      const res = await analyzeAttempt(attempt.id)
      if (!wasSpecific && res.result.click_quality?.specific) {
        emitXpGain(GAME_CONFIG.xp.aiSpecificClickBonus, 'AI Click Critic: Specific!')
      }
      onUpdated()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'AI analysis failed')
    } finally {
      setAnalyzing(false)
    }
  }

  const handleConfirm = async () => {
    if (!latest) return
    setSavingVerdict(true)
    setErr(null)
    try {
      await submitAnalysisVerdict(latest.id, {
        status: 'confirmed',
        apply_to_attempt: applyToAttempt,
      })
      setOverriding(false)
      onUpdated()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save verdict')
    } finally {
      setSavingVerdict(false)
    }
  }

  const handleSaveOverride = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!latest) return
    setSavingVerdict(true)
    setErr(null)
    try {
      await submitAnalysisVerdict(latest.id, {
        status: 'overridden',
        mistake_type: verMistake,
        bug_class: verBugClass,
        note: verNote,
        apply_to_attempt: applyToAttempt,
      })
      setOverriding(false)
      onUpdated()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save override')
    } finally {
      setSavingVerdict(false)
    }
  }

  return (
    <section
      className="ai-panel game-panel has-folder-tab"
      aria-label="AI analysis and click critic"
    >
      <span className="folder-tab" aria-hidden="true">
        AI DIAGNOSIS
      </span>
      <div className="ai-panel-head">
        <div className="ai-title-wrap">
          <Bot size={16} />
          <span>AI Click Critic &amp; Diagnosis</span>
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={analyzing || aiEnabled === false}
          onClick={() => void handleAnalyze()}
          title={
            aiEnabled === false
              ? 'Set ANTHROPIC_API_KEY in the server environment to enable'
              : 'Run Claude analysis on this attempt'
          }
        >
          <RefreshCw size={13} className={analyzing ? 'spin' : ''} />
          {analyzing ? 'Analyzing...' : latest ? 'Re-analyze' : 'Analyze attempt'}
        </button>
      </div>

      {aiEnabled === false && !latest && (
        <p className="muted-sm ai-hint">
          Add your Anthropic, OpenAI, or Gemini API key via the <strong>AI Key</strong> button in
          the top bar to enable Click Critic &amp; diagnosis.
        </p>
      )}

      {err && <div className="banner banner-error">{err}</div>}

      {latest && (
        <div className="ai-body">
          {/* Click Critic + Coach Dialogue */}
          <div className="critic-top">
            <span className="detail-section-label">
              <Sparkles size={12} /> Click critic
            </span>
            <span
              className={`meta-tag ${latest.result.click_quality.specific ? 'diff-easy' : 'diff-medium'}`}
            >
              {latest.result.click_quality.specific ? 'Specific' : 'Needs detail'}
            </span>
          </div>

          <BattleDialogue
            effects={effects}
            messages={((): DialoguePart[] => {
              const parts: DialoguePart[] = [
                {
                  speaker: 'Rotom Coach',
                  label: 'Click Critic',
                  text: latest.result.click_quality.feedback,
                },
                {
                  speaker: 'Rotom Coach',
                  label: 'Root Cause',
                  text: latest.result.root_cause,
                },
              ]
              if (latest.result.failing_input) {
                parts.push({
                  speaker: 'Rotom Coach',
                  label: 'Failing Input',
                  text: latest.result.failing_input,
                })
              }
              return parts
            })()}
          />

          <div className="ai-facts">
            <div>
              <span className="detail-section-label">Suggested mistake</span>
              <MistakeTypeChip mistakeType={latest.result.suggested_mistake_type} size="sm" />
            </div>
            <div>
              <span className="detail-section-label">Bug class</span>
              <span className="chip chip-sm">{latest.result.bug_class}</span>
            </div>
            <div style={{ minWidth: 140 }}>
              <span className="detail-section-label">Confidence</span>
              <HPBar
                value={Math.round(latest.result.confidence * 100)}
                effects={effects}
                size="sm"
              />
            </div>
          </div>

          {/* User verdict / override */}
          {latest.user_verdict && !overriding ? (
            <div className="verdict-saved">
              <div>
                <strong>
                  {latest.user_verdict.status === 'confirmed' ? 'Confirmed' : 'Overridden'}
                </strong>
                {latest.user_verdict.mistake_type && (
                  <span> · {latest.user_verdict.mistake_type}</span>
                )}
                {latest.user_verdict.bug_class && (
                  <span> ({latest.user_verdict.bug_class})</span>
                )}
                {latest.user_verdict.note && (
                  <p className="muted-sm" style={{ margin: '4px 0 0' }}>
                    {latest.user_verdict.note}
                  </p>
                )}
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setOverriding(true)}
              >
                <Edit3 size={13} /> Change
              </button>
            </div>
          ) : overriding ? (
            <form className="verdict-form" onSubmit={handleSaveOverride}>
              <div className="field">
                <label className="label">Ground-truth mistake type</label>
                <select
                  className="select"
                  value={verMistake}
                  onChange={(e) => setVerMistake(e.target.value)}
                >
                  {MISTAKE_TAXONOMY.map((mt) => (
                    <option key={mt} value={mt}>
                      {mt}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="label">Bug class</label>
                <select
                  className="select"
                  value={verBugClass}
                  onChange={(e) => setVerBugClass(e.target.value)}
                >
                  {BUG_CLASSES.map((bc) => (
                    <option key={bc} value={bc}>
                      {bc}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="label">Note (optional)</label>
                <input
                  type="text"
                  className="input"
                  value={verNote}
                  onChange={(e) => setVerNote(e.target.value)}
                  placeholder="Why you adjusted the label..."
                />
              </div>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={applyToAttempt}
                  onChange={(e) => setApplyToAttempt(e.target.checked)}
                />
                <span>Update attempt&apos;s mistake type too</span>
              </label>
              <div className="form-actions-right">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setOverriding(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={savingVerdict}>
                  {savingVerdict ? 'Saving...' : 'Save override'}
                </button>
              </div>
            </form>
          ) : (
            <div className="verdict-actions">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={applyToAttempt}
                  onChange={(e) => setApplyToAttempt(e.target.checked)}
                />
                <span>Sync mistake type to attempt</span>
              </label>
              <div className="form-actions-right">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setOverriding(true)}
                >
                  Override
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={savingVerdict}
                  onClick={() => void handleConfirm()}
                >
                  <Check size={13} /> Confirm
                </button>
              </div>
            </div>
          )}

          <span className="muted-sm">
            Model: {latest.model || 'claude'} ·{' '}
            {new Date(latest.created_at).toLocaleString()}
          </span>
        </div>
      )}
    </section>
  )
}
