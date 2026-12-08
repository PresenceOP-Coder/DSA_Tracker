import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import {
  Check,
  ExternalLink,
  Eye,
  Flame,
  RotateCcw,
  Sparkles,
} from 'lucide-react'
import { answerReview, getDueReviews } from '../api'
import { CodeDiff } from '../components/CodeDiff'
import { HPBar } from '../components/HPBar'
import { EmptyStateMascot, ThemeSpinner } from '../components/Mascots'
import { OutcomeBadge } from '../components/OutcomeBadge'
import { PokeDivider } from '../components/PokeDivider'
import { MistakeTypeChip, PatternTypeChip } from '../components/TypeChip'
import { WeeklyCatchRing } from '../components/WeeklyCatchRing'
import { getThemedCopy, type Theme } from '../theme/copy'
import { prefersReducedMotion, type EffectsLevel } from '../theme/effects'
import type { EvolutionStage } from '../theme/gameConfig'
import { getItemSprite, getMascotStageAssets } from '../theme/pokemonAssets'
import { playBlip } from '../theme/sound'
import { recordReviewAction } from '../theme/trainerState'
import {
  formatDuration,
  formatIntervalDays,
  type DueReviewsResponse,
  type ProblemPrefill,
  type ReviewCard,
  type ReviewRating,
} from '../types'

interface ReviewPageProps {
  refreshToken: number
  theme: Theme
  effects: EffectsLevel
  stage?: EvolutionStage
  weeklyReviewsCount?: number
  flavorText: boolean
  onReviewed: () => void
  onResolveBlind: (problem: ProblemPrefill) => void
}

function easeToPct(ease: number): number {
  return Math.max(0, Math.min(100, Math.round(((ease - 1.3) / 1.5) * 100)))
}

export function ReviewPage({
  refreshToken,
  theme,
  effects,
  stage = 3,
  weeklyReviewsCount = 0,
  flavorText,
  onReviewed,
  onResolveBlind,
}: ReviewPageProps) {
  const copy = getThemedCopy(theme)
  const [data, setData] = useState<DueReviewsResponse | null>(null)
  const [practiceAhead, setPracticeAhead] = useState(false)
  const [loading, setLoading] = useState(true)
  const [revealed, setRevealed] = useState(false)
  const [revealBurst, setRevealBurst] = useState(false)
  const [wildFlash, setWildFlash] = useState(false)
  const [confettiBalls, setConfettiBalls] = useState<number[]>([])
  const [ratingAnim, setRatingAnim] = useState<ReviewRating | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [reviewedInSession, setReviewedInSession] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const loadQueue = useCallback(async (all: boolean) => {
    setLoading(true)
    setError(null)
    try {
      const res = await getDueReviews(all)
      setData(res)
      setRevealed(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load review queue')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadQueue(practiceAhead)
  }, [loadQueue, practiceAhead, refreshToken])

  const currentCard: ReviewCard | undefined = data?.cards[0]
  const mascot = getMascotStageAssets(theme, stage)
  const foilHandlers =
    effects === 'full' && !prefersReducedMotion()
      ? {
          onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
            const rect = e.currentTarget.getBoundingClientRect()
            if (rect.width <= 0 || rect.height <= 0) return
            const px = Math.round(((e.clientX - rect.left) / rect.width) * 100)
            const py = Math.round(((e.clientY - rect.top) / rect.height) * 100)
            e.currentTarget.style.setProperty('--foil-x', `${px}%`)
            e.currentTarget.style.setProperty('--foil-y', `${py}%`)
            e.currentTarget.style.setProperty('--foil-active', '1')
          },
          onPointerLeave: (e: React.PointerEvent<HTMLElement>) => {
            e.currentTarget.style.setProperty('--foil-active', '0')
          },
        }
      : {}

  useEffect(() => {
    if (!currentCard?.resolve_blind || effects !== 'full' || prefersReducedMotion()) return
    setWildFlash(true)
    const t = window.setTimeout(() => setWildFlash(false), 210)
    return () => window.clearTimeout(t)
  }, [currentCard?.id, currentCard?.resolve_blind, effects])

  const triggerReveal = useCallback(() => {
    setRevealed(true)
    if (effects !== 'off' && !prefersReducedMotion()) {
      setRevealBurst(true)
      window.setTimeout(() => setRevealBurst(false), 550)
    }
  }, [effects])

  const handleRate = useCallback(
    async (rating: ReviewRating) => {
      if (!currentCard || submitting) return
      setSubmitting(true)
      setError(null)
      const useMotion = effects === 'full' && !prefersReducedMotion()
      if (effects !== 'off' && !prefersReducedMotion()) {
        setRatingAnim(rating)
      }
      try {
        await Promise.all([
          answerReview(currentCard.id, rating),
          useMotion ? new Promise<void>((r) => window.setTimeout(r, 220)) : Promise.resolve(),
        ])
        const { streakCount } = recordReviewAction(rating)
        if (
          streakCount > 0 &&
          streakCount % 5 === 0 &&
          effects === 'full' &&
          !prefersReducedMotion()
        ) {
          playBlip('catch')
          setConfettiBalls(Array.from({ length: 16 }, (_, i) => i))
          window.setTimeout(() => setConfettiBalls([]), 920)
        }
        setReviewedInSession((n) => n + 1)
        setData((prev) => {
          if (!prev) return prev
          const remaining = prev.cards.slice(1)
          const wasDue = new Date(currentCard.due_at).getTime() <= Date.now()
          return {
            ...prev,
            cards: remaining,
            due_count: wasDue ? Math.max(0, prev.due_count - 1) : prev.due_count,
          }
        })
        setRevealed(false)
        setRatingAnim(null)
        onReviewed()
      } catch (err) {
        setRatingAnim(null)
        setError(err instanceof Error ? err.message : 'Failed to submit review')
      } finally {
        setSubmitting(false)
      }
    },
    [currentCard, effects, onReviewed, submitting]
  )

  useEffect(() => {
    if (!currentCard) return
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return
      }
      if (!revealed && (e.code === 'Space' || e.key === 'Enter')) {
        e.preventDefault()
        triggerReveal()
        return
      }
      if (revealed) {
        if (e.key === '1') void handleRate('again')
        else if (e.key === '2') void handleRate('hard')
        else if (e.key === '3') void handleRate('good')
        else if (e.key === '4') void handleRate('easy')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [currentCard, handleRate, revealed, triggerReveal])

  const triggerResolveBlind = (card: ReviewCard) => {
    onResolveBlind({
      url: card.attempt.problem.url,
      title: card.attempt.problem.title,
      platform: card.attempt.problem.platform,
      difficulty: card.attempt.problem.difficulty,
    })
  }

  return (
    <div className="page-container">
      {wildFlash && <div className="wild-encounter-flash" aria-hidden="true" />}
      {confettiBalls.length > 0 && (
        <div className="confetti-layer" aria-hidden="true">
          {confettiBalls.map((idx) => (
            <img
              key={idx}
              src={getItemSprite('poke-ball')}
              width={18}
              height={18}
              alt=""
              className="pixel-sprite confetti-ball"
              style={
                {
                  left: `${12 + ((idx * 5.2) % 76)}%`,
                  '--cx': `${((idx % 2 === 0 ? 1 : -1) * (20 + (idx % 5) * 14))}px`,
                  '--cdelay': `${(idx % 4) * 45}ms`,
                } as CSSProperties
              }
            />
          ))}
        </div>
      )}
      <div className="page-header stagger-enter">
        <div>
          <h1 className="page-title">{flavorText ? 'Training' : 'Review queue'}</h1>
          <p className="page-subtitle">{copy.reviewSubtitle}</p>
        </div>

        <div className="review-header-stats">
          <WeeklyCatchRing completedCount={weeklyReviewsCount} />
          {data && (
            <span className="review-counter">
              {practiceAhead
                ? `${data.cards.length} cards in practice mode`
                : `${data.cards.length} due · ${data.total_cards} total`}
            </span>
          )}
          {practiceAhead && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setPracticeAhead(false)}
            >
              Back to due only
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="banner banner-error" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="empty-state">
          <ThemeSpinner theme={theme} label="Loading due cards..." />
        </div>
      ) : !currentCard ? (
        <div className="review-empty-card">
          <EmptyStateMascot theme={theme} stage={stage} effects={effects} />
          <h2>{copy.reviewEmptyTitle}</h2>
          <p className="muted">
            {data?.total_cards === 0
              ? copy.reviewEmptyZero
              : reviewedInSession > 0
                ? `You reviewed ${reviewedInSession} insight card${reviewedInSession === 1 ? '' : 's'} this session.`
                : copy.reviewEmptyQueueClear}
          </p>
          {data?.next_due_at && (
            <p className="muted-sm">
              Next card due: {new Date(data.next_due_at).toLocaleString()}
            </p>
          )}
          {data && data.total_cards > 0 && !practiceAhead && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setPracticeAhead(true)}
            >
              <RotateCcw size={14} />
              Practice all {data.total_cards} cards ahead of schedule
            </button>
          )}
        </div>
      ) : (
        <div className="review-stage">
          <PokeDivider label="Challenge Card" />
          <div
            key={currentCard.id}
            className={`review-flip-inner ${ratingAnim ? `rate-anim-${ratingAnim}` : ''}`}
          >
            {!revealed ? (
              <article
                className="review-card tcg-card game-panel has-folder-tab review-face-active"
              >
                <span className="folder-tab" aria-hidden="true">
                  CHALLENGE CARD
                </span>
                <div className="review-card-meta">
                  <div className="detail-badges">
                    {currentCard.attempt.problem.platform && (
                      <span className="meta-tag">{currentCard.attempt.problem.platform}</span>
                    )}
                    {currentCard.attempt.problem.difficulty && (
                      <span
                        className={`meta-tag diff-${currentCard.attempt.problem.difficulty.toLowerCase()}`}
                      >
                        {currentCard.attempt.problem.difficulty}
                      </span>
                    )}
                    <OutcomeBadge outcome={currentCard.attempt.outcome} flavorText={flavorText} />
                  </div>

                  <div className="review-card-stats">
                    <span>Reps: {currentCard.repetitions}</span>
                    <div className="review-ease-hp">
                      <HPBar
                        value={easeToPct(currentCard.ease)}
                        label={`Ease ${currentCard.ease.toFixed(2)}`}
                        effects={effects}
                        size="sm"
                      />
                    </div>
                  </div>
                </div>

                {currentCard.resolve_blind && (
                  <div className="blind-banner">
                    <div className="blind-banner-text">
                      <Flame size={16} />
                      <span>
                        This insight keeps slipping — consider a fresh <strong>re-solve blind</strong>.
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-stuck btn-sm"
                      onClick={() => triggerResolveBlind(currentCard)}
                    >
                      Re-solve blind
                    </button>
                  </div>
                )}

                <div className="review-front">
                  <h2 className="review-problem-title">{currentCard.attempt.problem.title}</h2>
                  {currentCard.attempt.problem.url && (
                    <a
                      href={currentCard.attempt.problem.url}
                      target="_blank"
                      rel="noreferrer"
                      className="detail-url"
                    >
                      Open problem statement <ExternalLink size={12} />
                    </a>
                  )}

                  <div className="review-prompt-box">
                    <span className="detail-section-label">Your first instinct</span>
                    <p className="review-instinct">
                      {currentCard.attempt.first_instinct || (
                        <em className="muted">
                          No first instinct recorded — recall the key insight for this problem.
                        </em>
                      )}
                    </p>
                  </div>
                </div>

                <div className="review-reveal-wrap">
                  <button
                    type="button"
                    className="btn btn-primary review-reveal-btn"
                    onClick={triggerReveal}
                  >
                    <Eye size={16} />
                    Reveal the click
                  </button>
                  <span className="muted-sm">Shortcut: Space or Enter</span>
                </div>
              </article>
            ) : (
              <article
                className={`review-card tcg-card tcg-card-foil game-panel has-folder-tab review-face-revealed ${
                  revealBurst ? 'review-reveal-burst' : ''
                }`}
                {...foilHandlers}
              >
                <span className="folder-tab" aria-hidden="true">
                  SOLUTION FOIL
                </span>
                {effects === 'full' && <div className="tcg-foil" aria-hidden="true" />}
                {revealBurst && <div className="review-burst-ring" aria-hidden="true" />}

              <div className="review-card-meta">
                <div className="detail-badges">
                  {currentCard.attempt.problem.platform && (
                    <span className="meta-tag">{currentCard.attempt.problem.platform}</span>
                  )}
                  {currentCard.attempt.problem.difficulty && (
                    <span
                      className={`meta-tag diff-${currentCard.attempt.problem.difficulty.toLowerCase()}`}
                    >
                      {currentCard.attempt.problem.difficulty}
                    </span>
                  )}
                  <OutcomeBadge outcome={currentCard.attempt.outcome} flavorText={flavorText} />
                </div>

                <div className="review-card-stats">
                  <span>Reps: {currentCard.repetitions}</span>
                  <div className="review-ease-hp">
                    <HPBar
                      value={easeToPct(currentCard.ease)}
                      label={`Ease ${currentCard.ease.toFixed(2)}`}
                      effects={effects}
                      size="sm"
                    />
                  </div>
                </div>
              </div>

              <div className="review-front">
                <h2 className="review-problem-title">{currentCard.attempt.problem.title}</h2>
                {currentCard.attempt.first_instinct && (
                  <p className="muted-sm" style={{ margin: '0 0 12px' }}>
                    <strong>First instinct:</strong> {currentCard.attempt.first_instinct}
                  </p>
                )}
              </div>

              <div className="review-back">
                <div className="detail-click-box">
                  <span className="detail-section-label">
                    <Sparkles size={13} /> The click
                  </span>
                  <p>{currentCard.attempt.click}</p>
                </div>

                {(currentCard.attempt.stuck_reason || currentCard.attempt.mistake_type) && (
                  <div className="review-extra-grid">
                    {currentCard.attempt.stuck_reason && (
                      <div className="detail-section">
                        <span className="detail-section-label">Where it broke</span>
                        <p className="detail-text">{currentCard.attempt.stuck_reason}</p>
                      </div>
                    )}
                    {currentCard.attempt.mistake_type && (
                      <div className="detail-section">
                        <span className="detail-section-label">Mistake type</span>
                        <div>
                          <MistakeTypeChip mistakeType={currentCard.attempt.mistake_type} />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {currentCard.attempt.patterns.length > 0 && (
                  <div className="detail-section">
                    <span className="detail-section-label">Patterns</span>
                    <div className="detail-chips">
                      {currentCard.attempt.patterns.map((p) => (
                        <PatternTypeChip key={p} pattern={p} size="md" />
                      ))}
                    </div>
                  </div>
                )}

                {currentCard.attempt.duration_sec !== null && (
                  <p className="muted-sm">
                    Original solve time: {formatDuration(currentCard.attempt.duration_sec)}
                  </p>
                )}

                <CodeDiff
                  failedCode={currentCard.attempt.failed_code}
                  finalCode={currentCard.attempt.final_code}
                />

                <div className="rating-section">
                  <div className="rating-grid">
                    <button
                      type="button"
                      className={`rate-btn rate-again ${ratingAnim === 'again' ? 'is-chosen' : ''}`}
                      disabled={submitting || !revealed}
                      onClick={() => void handleRate('again')}
                    >
                      <span className="rate-title">Again</span>
                      <span className="rate-sub">
                        {formatIntervalDays(currentCard.next_intervals.again_days)} · [1]
                      </span>
                    </button>
                    <button
                      type="button"
                      className={`rate-btn rate-hard ${ratingAnim === 'hard' ? 'is-chosen' : ''}`}
                      disabled={submitting || !revealed}
                      onClick={() => void handleRate('hard')}
                    >
                      <span className="rate-title">
                        {ratingAnim === 'hard' && <Check size={14} className="rate-tick" />}
                        Hard
                      </span>
                      <span className="rate-sub">
                        {formatIntervalDays(currentCard.next_intervals.hard_days)} · [2]
                      </span>
                    </button>
                    <button
                      type="button"
                      className={`rate-btn rate-good ${ratingAnim === 'good' ? 'is-chosen' : ''}`}
                      disabled={submitting || !revealed}
                      onClick={() => void handleRate('good')}
                    >
                      <span className="rate-title">
                        {ratingAnim === 'good' && <Check size={14} className="rate-tick" />}
                        Good
                      </span>
                      <span className="rate-sub">
                        {formatIntervalDays(currentCard.next_intervals.good_days)} · [3]
                      </span>
                    </button>
                    <button
                      type="button"
                      className={`rate-btn rate-easy ${ratingAnim === 'easy' ? 'is-chosen' : ''}`}
                      disabled={submitting || !revealed}
                      onClick={() => void handleRate('easy')}
                    >
                      <span className="rate-title">
                        {ratingAnim === 'easy' && <Sparkles size={14} className="rate-sparkle" />}
                        Easy
                      </span>
                      <span className="rate-sub">
                        {formatIntervalDays(currentCard.next_intervals.easy_days)} · [4]
                      </span>
                      {ratingAnim === 'easy' && (
                        <span className="easy-sparkles" aria-hidden="true">
                          <i />
                          <i />
                          <i />
                        </span>
                      )}
                    </button>
                  </div>

                  <div className="review-secondary-actions">
                    <div
                      className={`review-mascot-react ${
                        ratingAnim === 'again'
                          ? 'react-again'
                          : ratingAnim === 'easy'
                            ? 'react-easy'
                            : ''
                      }`}
                    >
                      <img
                        src={effects === 'off' ? mascot.artworkUrl : mascot.animatedUrl}
                        width={32}
                        height={32}
                        alt=""
                        aria-hidden="true"
                        className={effects === 'off' ? '' : 'pixel-sprite'}
                      />
                      {ratingAnim === 'again' && (
                        <span className="react-sweat" aria-hidden="true">
                          !
                        </span>
                      )}
                    </div>
                    {!currentCard.resolve_blind && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        tabIndex={!revealed ? -1 : 0}
                        onClick={() => triggerResolveBlind(currentCard)}
                      >
                        <RotateCcw size={13} />
                        Re-solve this problem blind
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </article>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
