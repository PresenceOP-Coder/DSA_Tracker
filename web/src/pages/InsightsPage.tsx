import { useEffect, useState, type CSSProperties } from 'react'
import {
  AlertTriangle,
  BarChart3,
  Bot,
  Clock,
  Compass,
  ExternalLink,
  RefreshCw,
  Repeat,
  Target,
} from 'lucide-react'
import { generateReport, getAISettings, getInsights, getLatestReport } from '../api'
import { BattleDialogue, type DialoguePart } from '../components/BattleDialogue'
import { HPBar } from '../components/HPBar'
import { EmptyStateMascot } from '../components/Mascots'
import { OutcomeBadge } from '../components/OutcomeBadge'
import { PageHeroBanner } from '../components/PageHeroBanner'
import { PokeDivider } from '../components/PokeDivider'
import { TrainerCard } from '../components/TrainerCard'
import {
  MistakeTypeChip,
  PatternTypeChip,
  TYPE_PALETTE,
  mistakeToType,
} from '../components/TypeChip'
import { getThemedCopy, type Theme } from '../theme/copy'
import { prefersReducedMotion, type EffectsLevel } from '../theme/effects'
import type { ComputedTrainerProgress } from '../theme/gameConfig'
import {
  getAnimatedSprite,
  getCoreArtwork,
  getPatternAnimatedDex,
  getPokedexArtwork,
} from '../theme/pokemonAssets'
import { getTiltHandlers } from '../theme/tilt'
import { formatDuration, type AggregateReport, type InsightsReport } from '../types'

interface InsightsPageProps {
  refreshToken: number
  theme: Theme
  effects: EffectsLevel
  flavorText: boolean
  trainerProgress?: ComputedTrainerProgress
}

function pct(value: number): string {
  return `${Math.round(value * 100)}%`
}

function useCountUp(target: number, enabled: boolean, durationMs = 700): number {
  const [val, setVal] = useState(enabled ? 0 : target)

  useEffect(() => {
    if (!enabled || target <= 0) {
      setVal(target)
      return
    }
    let rafId = 0
    const start = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs)
      const eased = 1 - Math.pow(1 - t, 3)
      setVal(Math.round(target * eased))
      if (t < 1) {
        rafId = requestAnimationFrame(step)
      }
    }
    setVal(0)
    rafId = requestAnimationFrame(step)
    return () => cancelAnimationFrame(rafId)
  }, [durationMs, enabled, target])

  return val
}

export function InsightsPage({
  refreshToken,
  theme,
  effects,
  flavorText,
  trainerProgress,
}: InsightsPageProps) {
  const copy = getThemedCopy(theme)
  const [report, setReport] = useState<InsightsReport | null>(null)
  const [aiReport, setAiReport] = useState<AggregateReport | null>(null)
  const [aiEnabled, setAiEnabled] = useState<boolean | null>(null)
  const [generating, setGenerating] = useState(false)
  const [reportErr, setReportErr] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    Promise.all([
      getInsights(),
      getLatestReport().catch(() => null),
      getAISettings().catch(() => ({ configured: false })),
    ])
      .then(([ins, rep, aiCfg]) => {
        if (!active) return
        setReport(ins)
        setAiReport(rep)
        setAiEnabled(aiCfg.configured)
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load insights')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [refreshToken])

  const handleGenerateReport = async () => {
    setGenerating(true)
    setReportErr(null)
    try {
      const created = await generateReport()
      setAiReport(created)
    } catch (e) {
      setReportErr(e instanceof Error ? e.message : 'Failed to generate AI report')
    } finally {
      setGenerating(false)
    }
  }

  const animate = effects !== 'off' && !prefersReducedMotion()
  const kpiSummary = report?.summary
  const animAttempts = useCountUp(kpiSummary?.total_attempts ?? 0, Boolean(kpiSummary && animate))
  const animSoloPct = useCountUp(
    kpiSummary ? Math.round(kpiSummary.solo_rate * 100) : 0,
    Boolean(kpiSummary && animate)
  )
  const animAvgDur = useCountUp(
    kpiSummary?.avg_duration_sec != null ? Math.round(kpiSummary.avg_duration_sec) : 0,
    Boolean(kpiSummary?.avg_duration_sec != null && animate)
  )
  const animFirstStuck = useCountUp(
    kpiSummary?.avg_first_stuck_sec != null ? Math.round(kpiSummary.avg_first_stuck_sec) : 0,
    Boolean(kpiSummary?.avg_first_stuck_sec != null && animate)
  )

  if (loading) {
    return (
      <div className="page-container" aria-busy="true" aria-label="Loading SQL insights">
        <div className="page-header">
          <div>
            <h1>Insights</h1>
            <p className="muted">Computing patterns across your logged attempts...</p>
          </div>
        </div>
        <section className="kpi-grid">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="kpi-card skeleton-card">
              <div className="skeleton-line skeleton-sm" />
              <div className="skeleton-line skeleton-lg" />
              <div className="skeleton-line skeleton-md" />
            </div>
          ))}
        </section>
        <div className="insights-two-col">
          {[0, 1].map((i) => (
            <section key={i} className="insight-panel skeleton-card">
              <div className="skeleton-line skeleton-md" />
              <div className="skeleton-line skeleton-full" />
              <div className="skeleton-line skeleton-full" />
              <div className="skeleton-line skeleton-lg" />
            </section>
          ))}
        </div>
      </div>
    )
  }

  if (error || !report) {
    return (
      <div className="page-container">
        <div className="banner banner-error">{error ?? 'Unable to load insights'}</div>
      </div>
    )
  }

  const { summary } = report
  const maxMistakeCount = report.mistakes[0]?.count ?? 1
  const tilt = getTiltHandlers(effects)

  const monthsMap = new Map<string, { mistake_type: string; count: number }[]>()
  for (const row of report.mistakes_by_month) {
    const list = monthsMap.get(row.month) ?? []
    list.push({ mistake_type: row.mistake_type, count: row.count })
    monthsMap.set(row.month, list)
  }
  const monthlyEntries = Array.from(monthsMap.entries()).slice(0, 6)

  return (
    <div className="page-container">
      <PageHeroBanner
        title={flavorText ? 'Trainer card' : 'Insights'}
        subtitle={copy.insightsSubtitle}
        theme={theme}
        stage={trainerProgress?.stage ?? 3}
      />

      {trainerProgress && (
        <div style={{ marginTop: 22, marginBottom: 18 }}>
          <TrainerCard progress={trainerProgress} theme={theme} effects={effects} />
        </div>
      )}

      {summary.total_attempts === 0 ? (
        <EmptyStateMascot
          theme={theme}
          stage={trainerProgress?.stage}
          effects={effects}
          heading={flavorText ? 'Trainer Card Ready' : 'No insights yet'}
          message={copy.insightsEmpty}
        />
      ) : (
        <div className="insights-stack">
          <PokeDivider label="Trainer Metrics & Analysis" />

          <div className="asym-layout insights-asym">
            <div className="asym-main">
              {/* KPI Summary Grid */}
              <section className="kpi-grid" aria-label="Summary metrics">
                <div
                  className={`kpi-card stagger-enter ${effects === 'full' ? 'tilt-card' : ''}`}
                  style={{ '--stagger': 1 } as CSSProperties}
                  {...tilt}
                >
                  <span className="kpi-label">Attempts logged</span>
                  <span className="kpi-value">{animAttempts}</span>
                  <span className="kpi-sub">across {summary.total_problems} unique problems</span>
                </div>

                <div className="kpi-card">
                  <span className="kpi-label">Solo solve rate</span>
                  <span className="kpi-value">{animSoloPct}%</span>
                  <div className="outcome-split-bar" title="Solo / Hint / Solution / Gave up">
                    <span
                      className="split-seg split-solo"
                      style={{ width: `${(summary.solo_count / summary.total_attempts) * 100}%` }}
                    />
                    <span
                      className="split-seg split-hint"
                      style={{ width: `${(summary.hint_count / summary.total_attempts) * 100}%` }}
                    />
                    <span
                      className="split-seg split-sol"
                      style={{
                        width: `${(summary.saw_solution_count / summary.total_attempts) * 100}%`,
                      }}
                    />
                    <span
                      className="split-seg split-gave"
                      style={{ width: `${(summary.gave_up_count / summary.total_attempts) * 100}%` }}
                    />
                  </div>
                  <span className="kpi-sub">
                    {summary.solo_count} solo · {summary.hint_count} hint ·{' '}
                    {summary.saw_solution_count} sol · {summary.gave_up_count} gave up
                  </span>
                </div>

                <div className="kpi-card">
                  <span className="kpi-label">Avg solve duration</span>
                  <span className="kpi-value">
                    {summary.avg_duration_sec !== null ? formatDuration(animAvgDur) : '—'}
                  </span>
                  <span className="kpi-sub">across timed attempts</span>
                </div>

                <div className="kpi-card">
                  <span className="kpi-label">Time to first stuck</span>
                  <span className="kpi-value">
                    {summary.avg_first_stuck_sec !== null ? formatDuration(animFirstStuck) : '—'}
                  </span>
                  <span className="kpi-sub">
                    {summary.avg_duration_when_stuck_sec !== null
                      ? `vs ${formatDuration(Math.round(summary.avg_duration_when_stuck_sec))} avg total when stuck`
                      : 'no stuck timestamps yet'}
                  </span>
                </div>
              </section>

              {/* Mistake Frequency + Same Mistake Clusters */}
              <div className="insights-two-col">
                <section className="insight-panel game-panel has-folder-tab">
                  <span className="folder-tab" aria-hidden="true">
                    MISTAKES
                  </span>
                  <div className="panel-head">
                    <BarChart3 size={16} />
                    <h2>Mistake types by frequency</h2>
                  </div>

                  {report.mistakes.length === 0 ? (
                    <p className="muted">No mistake types recorded yet.</p>
                  ) : (
                    <div className="bar-list">
                      {report.mistakes.map((m, idx) => {
                        const mType = mistakeToType(m.mistake_type)
                        const mColor = TYPE_PALETTE[mType].bg
                        return (
                          <div key={m.mistake_type} className="bar-row">
                            <div className="bar-row-top">
                              <MistakeTypeChip mistakeType={m.mistake_type} size="sm" />
                              <span className="bar-val">
                                {m.count} ({Math.round(m.percentage)}%)
                              </span>
                            </div>
                            <div className="bar-track">
                              <div
                                className={`bar-fill bar-fill-typed ${animate ? 'bar-fill-grow' : ''}`}
                                style={
                                  {
                                    width: `${(m.count / maxMistakeCount) * 100}%`,
                                    backgroundColor: mColor,
                                    '--bar-idx': idx,
                                  } as CSSProperties
                                }
                              />
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {monthlyEntries.length > 0 && (
                    <div className="monthly-block">
                      <span className="detail-section-label">By month</span>
                      <div className="monthly-list">
                        {monthlyEntries.map(([month, items]) => (
                          <div key={month} className="monthly-row">
                            <span className="monthly-ym">{month}</span>
                            <div className="monthly-tags">
                              {items.map((it) => (
                                <span key={`${month}-${it.mistake_type}`} className="chip chip-sm">
                                  {it.mistake_type} · <strong>{it.count}</strong>
                                </span>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </section>

                <section className="insight-panel game-panel has-folder-tab">
                  <span className="folder-tab" aria-hidden="true">
                    {theme === 'dark' ? 'STILL HAUNTING' : 'MIND ECHOES'}
                  </span>
                  <div className="panel-head">
                    <Repeat size={16} />
                    <h2>{copy.sameMistakeTitle}</h2>
                  </div>

                  {report.same_mistake_again.length === 0 ? (
                    <p className="muted">{copy.sameMistakeEmpty}</p>
                  ) : (
                    <div className="cluster-list">
                      {report.same_mistake_again.map((c, idx) => (
                        <div
                          key={`${c.pattern}-${c.mistake_type}`}
                          className={`cluster-card ${
                            theme === 'dark' && effects === 'full' ? 'cluster-card-float' : ''
                          }`}
                          style={{ '--cluster-idx': idx } as CSSProperties}
                        >
                          <div className="cluster-top">
                            <div className="cluster-tags">
                              <PatternTypeChip pattern={c.pattern} size="sm" />
                              <MistakeTypeChip mistakeType={c.mistake_type} size="sm" />
                            </div>
                            <span className="cluster-count">{c.count}×</span>
                          </div>
                          <ul className="cluster-examples">
                            {c.examples.map((ex) => (
                              <li key={ex.attempt_id}>
                                <strong>{ex.problem_title}:</strong> {ex.click}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>

              {/* Weak Patterns Table */}
              <section className="insight-panel game-panel has-folder-tab">
                <span className="folder-tab" aria-hidden="true">
                  WEAK PATTERNS
                </span>
                <div className="panel-head">
                  <Target size={16} />
                  <h2>Pattern breakdown (weakest first)</h2>
                </div>

                {report.patterns.length === 0 ? (
                  <p className="muted">
                    Tag attempts with patterns to compare solve rates and durations.
                  </p>
                ) : (
                  <div className="table-wrap">
                    <table className="insights-table">
                      <thead>
                        <tr>
                          <th>Pattern</th>
                          <th>Attempts</th>
                          <th>Solo HP</th>
                          <th>Outcome mix</th>
                          <th>Avg time</th>
                          <th>Review fail rate</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.patterns.map((p) => (
                          <tr key={p.pattern}>
                            <td className="td-strong">
                              <PatternTypeChip pattern={p.pattern} size="sm" />
                            </td>
                            <td className="td-mono">{p.total}</td>
                            <td style={{ minWidth: 150 }}>
                              <HPBar
                                value={Math.round(p.solo_rate * 100)}
                                effects={effects}
                                size="sm"
                              />
                            </td>
                            <td>
                              <div className="mini-split-bar" title="Solo / Hint / Solution / Gave up">
                                <span
                                  className="split-seg split-solo"
                                  style={{ width: `${(p.solo_count / p.total) * 100}%` }}
                                />
                                <span
                                  className="split-seg split-hint"
                                  style={{ width: `${(p.hint_count / p.total) * 100}%` }}
                                />
                                <span
                                  className="split-seg split-sol"
                                  style={{ width: `${(p.saw_solution_count / p.total) * 100}%` }}
                                />
                                <span
                                  className="split-seg split-gave"
                                  style={{ width: `${(p.gave_up_count / p.total) * 100}%` }}
                                />
                              </div>
                            </td>
                            <td className="td-mono">
                              {p.avg_duration_sec !== null ? (
                                <span className="inline-icon-text">
                                  <Clock size={12} /> {formatDuration(Math.round(p.avg_duration_sec))}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="td-mono">
                              {p.review_total > 0
                                ? `${pct(p.review_fail_rate)} (${p.review_fail_count}/${p.review_total})`
                                : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Repeat Struggle Problems & Miscalibration */}
              <div className="insights-two-col">
                <section className="insight-panel game-panel has-folder-tab">
                  <span className="folder-tab" aria-hidden="true">
                    STRUGGLES
                  </span>
                  <div className="panel-head">
                    <AlertTriangle size={16} />
                    <h2>Repeatedly needed hints or solutions</h2>
                  </div>

                  {report.repeat_struggle_problems.length === 0 ? (
                    <p className="muted">No problems with 2+ non-solo attempts yet.</p>
                  ) : (
                    <div className="struggle-list">
                      {report.repeat_struggle_problems.map((sp) => (
                        <div key={sp.problem_id} className="struggle-row">
                          <div>
                            <div className="struggle-title-row">
                              <strong>{sp.title}</strong>
                              {sp.url && (
                                <a href={sp.url} target="_blank" rel="noreferrer" className="detail-url">
                                  <ExternalLink size={12} />
                                </a>
                              )}
                            </div>
                            <div className="attempt-meta-inline">
                              {sp.platform && <span className="meta-tag">{sp.platform}</span>}
                              {sp.difficulty && (
                                <span className={`meta-tag diff-${sp.difficulty.toLowerCase()}`}>
                                  {sp.difficulty}
                                </span>
                              )}
                              {sp.latest_mistake && (
                                <MistakeTypeChip mistakeType={sp.latest_mistake} size="sm" />
                              )}
                            </div>
                          </div>
                          <span className="td-mono muted-sm">
                            {sp.non_solo_attempts}/{sp.total_attempts} non-solo
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="insight-panel game-panel has-folder-tab">
                  <span className="folder-tab" aria-hidden="true">
                    CALIBRATION
                  </span>
                  <div className="panel-head">
                    <AlertTriangle size={16} />
                    <h2>Confidence miscalibration</h2>
                  </div>

                  {report.miscalibrated.length === 0 ? (
                    <p className="muted">
                      No attempts where confidence was 4–5 but outcome was saw solution or gave up.
                    </p>
                  ) : (
                    <div className="struggle-list">
                      {report.miscalibrated.map((mc) => (
                        <div key={mc.attempt_id} className="cluster-card">
                          <div className="cluster-top">
                            <strong>{mc.problem_title}</strong>
                            <div className="attempt-meta-inline">
                              <span className="meta-tag">Conf {mc.confidence}/5</span>
                              <OutcomeBadge outcome={mc.outcome} flavorText={flavorText} />
                            </div>
                          </div>
                          <p className="miscal-click">{mc.click}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>

            <aside className="asym-side sticky-col insights-side" aria-label="AI Coach and Pattern Party">
              {/* Rotom AI Aggregate Report */}
              <section
                className="insight-panel ai-report-panel game-panel has-folder-tab"
                aria-label="AI weekly aggregate report"
              >
                <span className="folder-tab" aria-hidden="true">
                  ROTOM REPORT
                </span>
                <div className="ai-panel-head">
                  <div className="panel-head" style={{ marginBottom: 0 }}>
                    <Bot size={16} />
                    <h2>Rotom AI Coach</h2>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={generating || aiEnabled === false}
                    onClick={() => void handleGenerateReport()}
                    title={
                      aiEnabled === false
                        ? 'Set ANTHROPIC_API_KEY to generate AI reports'
                        : 'Generate a fresh report from current SQL stats'
                    }
                  >
                    <RefreshCw size={13} className={generating ? 'spin' : ''} />
                    {generating ? 'Generating...' : aiReport ? 'Regenerate' : 'Generate report'}
                  </button>
                </div>

                {reportErr && <div className="banner banner-error">{reportErr}</div>}

                {!aiReport ? (
                  <BattleDialogue
                    effects={effects}
                    messages={[
                      {
                        speaker: 'Rotom Coach',
                        label: aiEnabled === false ? 'Key Needed' : 'Ready',
                        text:
                          aiEnabled === false
                            ? 'Add your Anthropic, OpenAI, or Gemini API key via AI Key in the top bar to unlock weekly coaching reports.'
                            : 'Bzzzt! Click Generate report to scan your last 40 attempts for weak patterns and practice targets.',
                      },
                    ]}
                  />
                ) : (
                  <div className="ai-report-body">
                    <BattleDialogue
                      effects={effects}
                      messages={((): DialoguePart[] => {
                        const parts: DialoguePart[] = [
                          {
                            speaker: 'Rotom Coach',
                            label: 'Weekly Summary',
                            text: aiReport.result.summary,
                          },
                        ]
                        for (const wp of aiReport.result.weak_patterns.slice(0, 3)) {
                          parts.push({
                            speaker: 'Rotom Coach',
                            label: `Focus · ${wp.pattern}`,
                            text: wp.diagnosis,
                          })
                        }
                        return parts
                      })()}
                    />

                    {aiReport.result.practice_recommendations.length > 0 && (
                      <div className="practice-block">
                        <span className="detail-section-label">
                          <Compass size={12} /> Targeted practice
                        </span>
                        <div className="practice-grid">
                          {aiReport.result.practice_recommendations.map((rec, idx) => (
                            <div key={idx} className="practice-card">
                              <strong className="practice-focus">{rec.focus_area}</strong>
                              <p className="practice-action">{rec.action}</p>
                              <span className="muted-sm">Goal: {rec.goal}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {aiReport.result.top_recurring_mistakes.length > 0 && (
                      <div className="report-sub-grid">
                        <div>
                          <span className="detail-section-label">Top recurring mistakes</span>
                          <ul className="report-list">
                            {aiReport.result.top_recurring_mistakes.map((rm, idx) => (
                              <li key={idx}>
                                <strong>{rm.mistake_type}:</strong> {rm.explanation}
                                {rm.example_attempts?.length > 0 && (
                                  <span className="muted-sm">
                                    {' '}
                                    ({rm.example_attempts.map((e) => e.title).join(', ')})
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    )}

                    <span className="muted-sm">
                      Generated {new Date(aiReport.created_at).toLocaleString()} ·{' '}
                      {aiReport.model || 'claude'}
                    </span>
                  </div>
                )}
              </section>

              {/* Battle Party Bar (Strongest 6 + Needs training red HP bars) */}
              {report.patterns.length > 0 && (() => {
                const sortedStrongest = [...report.patterns].sort(
                  (a, b) => b.solo_rate - a.solo_rate || b.total - a.total
                )
                const partySix = sortedStrongest.slice(0, 6)
                const needsTraining = [...report.patterns]
                  .filter((p) => p.solo_rate < 0.5)
                  .sort((a, b) => a.solo_rate - b.solo_rate)
                  .slice(0, 4)

                return (
                  <section className="insight-panel game-panel has-folder-tab" aria-label="Pattern party">
                    <span className="folder-tab" aria-hidden="true">
                      PARTY
                    </span>
                    <div className="panel-head">
                      <Target size={16} />
                      <h2>Pattern party (strongest {partySix.length})</h2>
                    </div>
                    <div className="party-grid party-grid-side">
                      {partySix.map((pat, patIdx) => {
                        const dex = getPatternAnimatedDex(pat.pattern)
                        const useAnimated = effects !== 'off' && patIdx < 5
                        const spriteUrl = !useAnimated
                          ? dex <= 150
                            ? getPokedexArtwork(dex)
                            : getCoreArtwork(dex)
                          : getAnimatedSprite(dex)
                        const soloPct = Math.round(pat.solo_rate * 100)
                        return (
                          <div key={pat.pattern} className="party-slot">
                            <img
                              src={spriteUrl}
                              width={42}
                              height={42}
                              loading="lazy"
                              alt={`${pat.pattern} companion sprite`}
                              className={`${useAnimated ? 'pixel-sprite' : ''} party-sprite`}
                            />
                            <div className="party-slot-info">
                              <span className="party-slot-name" title={pat.pattern}>
                                {pat.pattern}
                              </span>
                              <HPBar value={soloPct} effects={effects} size="sm" />
                              <span className="muted-sm">{pat.total} attempts</span>
                            </div>
                          </div>
                        )
                      })}
                    </div>

                    {needsTraining.length > 0 && (
                      <div className="needs-training-row">
                        <span className="detail-section-label">Needs training</span>
                        <div className="needs-training-bars">
                          {needsTraining.map((nt) => (
                            <div key={nt.pattern} className="training-hp-row">
                              <div className="training-hp-top">
                                <PatternTypeChip pattern={nt.pattern} size="sm" />
                                <span className="td-mono">{pct(nt.solo_rate)} solo</span>
                              </div>
                              <HPBar
                                value={Math.round(nt.solo_rate * 100)}
                                tone="low"
                                showPercent={false}
                                effects={effects}
                                size="sm"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </section>
                )
              })()}
            </aside>
          </div>
        </div>
      )}
    </div>
  )
}
