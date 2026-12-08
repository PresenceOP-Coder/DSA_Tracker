import { useEffect, useState, type CSSProperties } from 'react'
import {
  Clock,
  Edit3,
  ExternalLink,
  Flag,
  Grid,
  History,
  List,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import {
  deleteAttempt,
  getAttempt,
  getSimilarForAttempt,
  listAttempts,
  listPatterns,
  updateAttempt,
} from '../api'
import { AnalysisPanel } from '../components/AnalysisPanel'
import { CodeDiff } from '../components/CodeDiff'
import { EmptyStateMascot, ThemeSpinner } from '../components/Mascots'
import { OutcomeBadge } from '../components/OutcomeBadge'
import { MistakeTypeChip, PatternTypeChip } from '../components/TypeChip'
import { getThemedCopy, type Theme } from '../theme/copy'
import type { EffectsLevel } from '../theme/effects'
import {
  findRedemptionProblemIds,
  isFailedOutcome,
  type EvolutionStage,
} from '../theme/gameConfig'
import { getPokedexArtwork, getProblemDex } from '../theme/pokemonAssets'
import { getTiltHandlers } from '../theme/tilt'
import {
  DIFFICULTIES,
  MISTAKE_TAXONOMY,
  OUTCOMES,
  formatDuration,
  type Attempt,
  type AttemptFilters,
  type Outcome,
  type SimilarAttempt,
} from '../types'

interface HistoryPageProps {
  refreshToken: number
  theme: Theme
  effects?: EffectsLevel
  stage?: EvolutionStage
  redemptionProblemIds?: Set<number>
  flavorText: boolean
  onDeleted: () => void
}

export function HistoryPage({
  refreshToken,
  theme,
  effects = 'full',
  stage = 3,
  redemptionProblemIds,
  flavorText,
  onDeleted,
}: HistoryPageProps) {
  const copy = getThemedCopy(theme)
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [viewMode, setViewMode] = useState<'list' | 'pokedex'>('list')
  const [patterns, setPatterns] = useState<string[]>([])
  const [filters, setFilters] = useState<AttemptFilters>({})
  const [searchInput, setSearchInput] = useState('')
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<Attempt | null>(null)
  const [similar, setSimilar] = useState<SimilarAttempt[]>([])
  const [editing, setEditing] = useState(false)
  const [savingEdit, setSavingEdit] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)

  // Editable fields state
  const [editClick, setEditClick] = useState('')
  const [editOutcome, setEditOutcome] = useState<Outcome>('solo')
  const [editMistake, setEditMistake] = useState('')
  const [editInstinct, setEditInstinct] = useState('')
  const [editStuckReason, setEditStuckReason] = useState('')
  const [editPatterns, setEditPatterns] = useState('')
  const [editFailedCode, setEditFailedCode] = useState('')
  const [editFinalCode, setEditFinalCode] = useState('')
  const [editNotes, setEditNotes] = useState('')

  useEffect(() => {
    const id = window.setTimeout(() => {
      setFilters((prev) => ({ ...prev, q: searchInput.trim() || undefined }))
    }, 200)
    return () => window.clearTimeout(id)
  }, [searchInput])

  useEffect(() => {
    let active = true
    setLoading(true)
    Promise.all([listAttempts(filters), listPatterns()])
      .then(([list, pats]) => {
        if (!active) return
        setAttempts(list)
        setPatterns(pats)
        if (selected) {
          const updated = list.find((a) => a.id === selected.id) ?? null
          setSelected(updated)
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [filters, refreshToken])

  const openDetail = (a: Attempt) => {
    setSelected(a)
    setEditing(false)
    setEditError(null)
  }

  useEffect(() => {
    if (!selected) {
      setSimilar([])
      return
    }
    let active = true
    getSimilarForAttempt(selected.id)
      .then((list) => {
        if (active) setSimilar(list)
      })
      .catch(() => {
        if (active) setSimilar([])
      })
    return () => {
      active = false
    }
  }, [selected?.id])

  const jumpToAttempt = async (id: number) => {
    const inList = attempts.find((a) => a.id === id)
    if (inList) {
      openDetail(inList)
      return
    }
    try {
      const fetched = await getAttempt(id)
      openDetail(fetched)
    } catch {
      // ignore if deleted
    }
  }

  const startEditing = (a: Attempt) => {
    setEditClick(a.click)
    setEditOutcome(a.outcome)
    setEditMistake(a.mistake_type)
    setEditInstinct(a.first_instinct)
    setEditStuckReason(a.stuck_reason)
    setEditPatterns(a.patterns.join(', '))
    setEditFailedCode(a.failed_code)
    setEditFinalCode(a.final_code)
    setEditNotes(a.notes)
    setEditError(null)
    setEditing(true)
  }

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selected) return
    setSavingEdit(true)
    setEditError(null)
    try {
      const parsedPatterns = editPatterns
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
      const updated = await updateAttempt(selected.id, {
        click: editClick,
        outcome: editOutcome,
        mistake_type: editMistake,
        first_instinct: editInstinct,
        stuck_reason: editStuckReason,
        patterns: parsedPatterns,
        failed_code: editFailedCode,
        final_code: editFinalCode,
        notes: editNotes,
      })
      setSelected(updated)
      setAttempts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)))
      setEditing(false)
      listPatterns().then(setPatterns).catch(() => {})
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to update attempt')
    } finally {
      setSavingEdit(false)
    }
  }

  const handleDelete = async (id: number) => {
    if (!window.confirm('Delete this logged attempt?')) return
    await deleteAttempt(id)
    setSelected(null)
    setAttempts((prev) => prev.filter((a) => a.id !== id))
    onDeleted()
  }

  const hasFilters = Boolean(
    searchInput || filters.pattern || filters.mistake_type || filters.outcome || filters.difficulty
  )

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">{flavorText ? 'Pokédex' : 'Attempt history'}</h1>
          <p className="page-subtitle">{copy.historySubtitle}</p>
        </div>
        <div className="view-toggle" role="group" aria-label="History view mode">
          <button
            type="button"
            className={`btn btn-sm ${viewMode === 'list' ? 'btn-primary' : 'btn-ghost'}`}
            aria-pressed={viewMode === 'list'}
            onClick={() => setViewMode('list')}
          >
            <List size={14} />
            List
          </button>
          <button
            type="button"
            className={`btn btn-sm ${viewMode === 'pokedex' ? 'btn-primary' : 'btn-ghost'}`}
            aria-pressed={viewMode === 'pokedex'}
            onClick={() => setViewMode('pokedex')}
          >
            <Grid size={14} />
            Pokédex
          </button>
        </div>
      </div>

      <section className="filter-bar" aria-label="Filter attempts">
        <div className="search-wrap">
          <Search size={15} className="search-icon" />
          <input
            type="search"
            className="input search-input"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search title, click, instinct, notes..."
          />
        </div>

        <select
          className="select filter-select"
          value={filters.mistake_type ?? ''}
          onChange={(e) =>
            setFilters((p) => ({ ...p, mistake_type: e.target.value || undefined }))
          }
          aria-label="Filter by mistake type"
        >
          <option value="">All mistake types</option>
          {MISTAKE_TAXONOMY.map((mt) => (
            <option key={mt} value={mt}>
              {mt}
            </option>
          ))}
        </select>

        <select
          className="select filter-select"
          value={filters.pattern ?? ''}
          onChange={(e) => setFilters((p) => ({ ...p, pattern: e.target.value || undefined }))}
          aria-label="Filter by pattern"
        >
          <option value="">All patterns</option>
          {patterns.map((pat) => (
            <option key={pat} value={pat}>
              {pat}
            </option>
          ))}
        </select>

        <select
          className="select filter-select"
          value={filters.outcome ?? ''}
          onChange={(e) => setFilters((p) => ({ ...p, outcome: e.target.value || undefined }))}
          aria-label="Filter by outcome"
        >
          <option value="">All outcomes</option>
          {OUTCOMES.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>

        <select
          className="select filter-select"
          value={filters.difficulty ?? ''}
          onChange={(e) => setFilters((p) => ({ ...p, difficulty: e.target.value || undefined }))}
          aria-label="Filter by difficulty"
        >
          <option value="">All difficulties</option>
          {DIFFICULTIES.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>

        {hasFilters && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setSearchInput('')
              setFilters({})
            }}
          >
            Reset
          </button>
        )}
      </section>

      <div className={`history-layout ${selected ? 'has-detail' : ''}`}>
        <div className="attempt-list">
          {loading ? (
            <div className="empty-state">
              <ThemeSpinner theme={theme} label="Loading attempts..." />
            </div>
          ) : attempts.length === 0 ? (
            <div className="empty-state empty-state-with-mascot">
              <EmptyStateMascot theme={theme} stage={stage} effects={effects} />
              <p style={{ margin: 0 }}>
                {hasFilters ? copy.historyFilteredEmpty : copy.historyEmpty}
              </p>
            </div>
          ) : viewMode === 'pokedex' ? (
            <div className="pokedex-grid">
              {(() => {
                const redeemed = redemptionProblemIds ?? findRedemptionProblemIds(attempts)
                const byProblem = new Map<
                  number,
                  {
                    latest: Attempt
                    hasCaught: boolean
                    hasSeen: boolean
                    patterns: string[]
                  }
                >()
                for (const a of attempts) {
                  const prev = byProblem.get(a.problem_id)
                  const caught = a.outcome === 'solo' || a.outcome === 'hint'
                  const seen = a.outcome === 'saw_solution'
                  if (!prev) {
                    byProblem.set(a.problem_id, {
                      latest: a,
                      hasCaught: caught,
                      hasSeen: seen,
                      patterns: [...a.patterns],
                    })
                  } else {
                    prev.hasCaught = prev.hasCaught || caught
                    prev.hasSeen = prev.hasSeen || seen
                    for (const pat of a.patterns) {
                      if (!prev.patterns.includes(pat)) prev.patterns.push(pat)
                    }
                  }
                }
                return Array.from(byProblem.values()).map((entry, idx) => {
                  const a = entry.latest
                  const { dex, code } = getProblemDex(a.problem_id)
                  const isShiny = redeemed.has(a.problem_id)
                  const statusClass = entry.hasCaught
                    ? 'pokedex-caught'
                    : entry.hasSeen || !isFailedOutcome(a.outcome)
                      ? 'pokedex-seen'
                      : 'pokedex-fled'
                  const statusLabel = isShiny
                    ? 'Shiny!'
                    : entry.hasCaught
                      ? 'Caught'
                      : entry.hasSeen
                        ? 'Seen'
                        : 'Fled'
                  const artUrl = getPokedexArtwork(dex, isShiny)
                  return (
                    <button
                      key={a.problem_id}
                      type="button"
                      className={`pokedex-card stagger-enter ${
                        effects === 'full' ? 'tilt-card' : ''
                      } ${statusClass} ${isShiny ? 'is-shiny' : ''} ${
                        selected?.id === a.id ? 'selected' : ''
                      }`}
                      style={{ '--stagger': Math.min(idx, 10) } as CSSProperties}
                      onClick={() => openDetail(a)}
                      {...getTiltHandlers(effects)}
                    >
                      <div className="pokedex-card-top">
                        <span className="pokedex-dex-code">{code}</span>
                        <span className={`pokedex-status-tag ${statusClass}`}>
                          {statusLabel}
                        </span>
                      </div>
                      <div className="pokedex-art-wrap">
                        <img
                          src={artUrl}
                          width={88}
                          height={88}
                          loading="lazy"
                          alt={
                            statusClass === 'pokedex-fled'
                              ? `Unregistered silhouette ${code} for ${a.problem.title}`
                              : `${code} artwork for ${a.problem.title}`
                          }
                          className={`pokedex-art ${statusClass === 'pokedex-fled' ? 'is-silhouette' : ''}`}
                        />
                      </div>
                      <h2 className="pokedex-title">{a.problem.title}</h2>
                      {entry.patterns.length > 0 && (
                        <div className="pokedex-chips">
                          {entry.patterns.slice(0, 3).map((pat) => (
                            <PatternTypeChip key={pat} pattern={pat} size="sm" />
                          ))}
                        </div>
                      )}
                      <p className="pokedex-entry-text" title={a.click}>
                        {a.click}
                      </p>
                    </button>
                  )
                })
              })()}
            </div>
          ) : (
            attempts.map((a) => (
              <article
                key={a.id}
                className={`attempt-card ${selected?.id === a.id ? 'selected' : ''}`}
                onClick={() => openDetail(a)}
              >
                <div className="attempt-card-top">
                  <div className="attempt-title-wrap">
                    <h2 className="attempt-title">{a.problem.title}</h2>
                    <div className="attempt-meta-inline">
                      {a.problem.platform && <span className="meta-tag">{a.problem.platform}</span>}
                      {a.problem.difficulty && (
                        <span className={`meta-tag diff-${a.problem.difficulty.toLowerCase()}`}>
                          {a.problem.difficulty}
                        </span>
                      )}
                      <OutcomeBadge outcome={a.outcome} flavorText={flavorText} />
                    </div>
                  </div>
                  <div className="attempt-stats-right">
                    <span className="muted-sm">
                      {new Date(a.started_at).toLocaleDateString()}
                    </span>
                    {a.duration_sec !== null && (
                      <span className="stat-mini">
                        <Clock size={12} /> {formatDuration(a.duration_sec)}
                      </span>
                    )}
                    {a.stuck_events.length > 0 && (
                      <span className="stat-mini">
                        <Flag size={12} /> {a.stuck_events.length}
                      </span>
                    )}
                  </div>
                </div>

                <p className="attempt-click-preview">
                  <Sparkles size={13} className="click-icon" />
                  <span>{a.click}</span>
                </p>

                <div className="attempt-card-bottom">
                  {a.mistake_type && <MistakeTypeChip mistakeType={a.mistake_type} size="sm" />}
                  {a.patterns.map((pat) => (
                    <PatternTypeChip key={pat} pattern={pat} size="sm" />
                  ))}
                </div>
              </article>
            ))
          )}
        </div>

        {selected && (
          <aside className="detail-panel game-panel has-folder-tab" aria-label="Attempt details">
            <span className="folder-tab" aria-hidden="true">
              POKÉDEX ENTRY
            </span>
            <div className="detail-header">
              <div>
                <div className="detail-badges">
                  {selected.problem.platform && (
                    <span className="meta-tag">{selected.problem.platform}</span>
                  )}
                  {selected.problem.difficulty && (
                    <span className={`meta-tag diff-${selected.problem.difficulty.toLowerCase()}`}>
                      {selected.problem.difficulty}
                    </span>
                  )}
                  <OutcomeBadge outcome={selected.outcome} flavorText={flavorText} />
                </div>
                <h2 className="detail-title">{selected.problem.title}</h2>
                {selected.problem.url && (
                  <a
                    href={selected.problem.url}
                    target="_blank"
                    rel="noreferrer"
                    className="detail-url"
                  >
                    Open problem <ExternalLink size={12} />
                  </a>
                )}
              </div>

              <div className="detail-actions">
                {!editing && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => startEditing(selected)}
                  >
                    <Edit3 size={14} /> Edit
                  </button>
                )}
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => void handleDelete(selected.id)}
                  title="Delete attempt"
                >
                  <Trash2 size={15} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setSelected(null)}
                  title="Close detail"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {editing ? (
              <form className="detail-edit-form" onSubmit={saveEdit}>
                {editError && <div className="banner banner-error">{editError}</div>}

                <div className="field">
                  <label className="label">Outcome</label>
                  <select
                    className="select"
                    value={editOutcome}
                    onChange={(e) => setEditOutcome(e.target.value as Outcome)}
                  >
                    {OUTCOMES.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label className="label">The click</label>
                  <textarea
                    rows={2}
                    className="textarea"
                    value={editClick}
                    onChange={(e) => setEditClick(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label className="label">Mistake type</label>
                  <select
                    className="select"
                    value={editMistake}
                    onChange={(e) => setEditMistake(e.target.value)}
                  >
                    <option value="">None / clean solve</option>
                    {MISTAKE_TAXONOMY.map((mt) => (
                      <option key={mt} value={mt}>
                        {mt}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label className="label">First instinct</label>
                  <textarea
                    rows={2}
                    className="textarea"
                    value={editInstinct}
                    onChange={(e) => setEditInstinct(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label className="label">Where it broke</label>
                  <textarea
                    rows={2}
                    className="textarea"
                    value={editStuckReason}
                    onChange={(e) => setEditStuckReason(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label className="label">Patterns (comma separated)</label>
                  <input
                    type="text"
                    className="input"
                    value={editPatterns}
                    onChange={(e) => setEditPatterns(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label className="label">Failed code</label>
                  <textarea
                    rows={4}
                    className="textarea code-textarea"
                    value={editFailedCode}
                    onChange={(e) => setEditFailedCode(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label className="label">Final code</label>
                  <textarea
                    rows={4}
                    className="textarea code-textarea"
                    value={editFinalCode}
                    onChange={(e) => setEditFinalCode(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label className="label">Notes</label>
                  <textarea
                    rows={2}
                    className="textarea"
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                  />
                </div>

                <div className="form-actions-right">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setEditing(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={savingEdit}>
                    {savingEdit ? 'Saving...' : 'Save changes'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="detail-body">
                <div className="detail-metrics">
                  <div>
                    <span className="detail-metric-label">Logged</span>
                    <span className="detail-metric-val">
                      {new Date(selected.started_at).toLocaleString()}
                    </span>
                  </div>
                  <div>
                    <span className="detail-metric-label">Duration</span>
                    <span className="detail-metric-val">
                      {formatDuration(selected.duration_sec)}
                    </span>
                  </div>
                  <div>
                    <span className="detail-metric-label">Confidence</span>
                    <span className="detail-metric-val">
                      {selected.confidence ? `${selected.confidence} / 5` : '—'}
                      {selected.hint_level && selected.hint_level > 0
                        ? ` · Hint L${selected.hint_level}`
                        : ''}
                    </span>
                  </div>
                </div>

                <div className="detail-click-box">
                  <span className="detail-section-label">
                    <Sparkles size={13} /> The click
                  </span>
                  <p>{selected.click}</p>
                </div>

                {selected.mistake_type && (
                  <div className="detail-section">
                    <span className="detail-section-label">Mistake type</span>
                    <div>
                      <MistakeTypeChip mistakeType={selected.mistake_type} />
                    </div>
                  </div>
                )}

                {selected.patterns.length > 0 && (
                  <div className="detail-section">
                    <span className="detail-section-label">Patterns</span>
                    <div className="detail-chips">
                      {selected.patterns.map((p) => (
                        <PatternTypeChip key={p} pattern={p} size="md" />
                      ))}
                    </div>
                  </div>
                )}

                {selected.first_instinct && (
                  <div className="detail-section">
                    <span className="detail-section-label">First instinct</span>
                    <p className="detail-text">{selected.first_instinct}</p>
                  </div>
                )}

                {selected.stuck_reason && (
                  <div className="detail-section">
                    <span className="detail-section-label">Where it broke</span>
                    <p className="detail-text">{selected.stuck_reason}</p>
                  </div>
                )}

                {selected.stuck_events.length > 0 && (
                  <div className="detail-section">
                    <span className="detail-section-label">Stuck timeline</span>
                    <ul className="stuck-list">
                      {selected.stuck_events.map((ev, i) => (
                        <li key={ev.id ?? i} className="stuck-item">
                          <span className="stuck-stamp">{formatDuration(ev.at_sec)}</span>
                          <span className="stuck-note">
                            {ev.note || <em className="muted">Marked stuck</em>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {selected.notes && (
                  <div className="detail-section">
                    <span className="detail-section-label">Notes</span>
                    <p className="detail-text">{selected.notes}</p>
                  </div>
                )}

                <CodeDiff failedCode={selected.failed_code} finalCode={selected.final_code} />

                <AnalysisPanel
                  attempt={selected}
                  effects={effects}
                  onUpdated={() => {
                    onDeleted()
                  }}
                />

                {similar.length > 0 && (
                  <div className="similar-box">
                    <div className="similar-head">
                      <History size={14} />
                      <span>{copy.similarTitle}</span>
                    </div>
                    <div className="similar-list">
                      {similar.map((s) => (
                        <button
                          key={s.attempt_id}
                          type="button"
                          className="similar-item similar-item-btn"
                          onClick={() => void jumpToAttempt(s.attempt_id)}
                        >
                          <div className="similar-top">
                            <strong>{s.problem_title}</strong>
                            <div className="attempt-meta-inline">
                              {s.mistake_type && (
                                <MistakeTypeChip mistakeType={s.mistake_type} size="sm" />
                              )}
                              {s.reasons.map((r) => (
                                <span key={r} className="meta-tag">
                                  {r}
                                </span>
                              ))}
                            </div>
                          </div>
                          <p className="similar-click">{s.click}</p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  )
}
