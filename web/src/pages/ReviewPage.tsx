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
import { PageHeroBanner } from '../components/PageHeroBanner'
import { PokeDivider } from '../components/PokeDivider'
import {
  EnergySymbolChip,
  MistakeTypeChip,
  TYPE_PALETTE,
  mistakeToType,
  patternToType,
} from '../components/TypeChip'
import { WeeklyCatchRing } from '../components/WeeklyCatchRing'
import { getThemedCopy, type Theme } from '../theme/copy'
import { prefersReducedMotion, type EffectsLevel } from '../theme/effects'
import type { EvolutionStage } from '../theme/gameConfig'
import {
  getItemSprite,
  getMascotStageAssets,
  getPokedexArtwork,
  getProblemDex,
} from '../theme/pokemonAssets'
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

  const dueCount = data?.cards.length ?? 0
  const ballBeltCount = Math.min(dueCount, 8)
  const cardType = currentCard
    ? currentCard.attempt.mistake_type
      ? mistakeToType(currentCard.attempt.mistake_type)
      : currentCard.attempt.patterns[0]
        ? patternToType(currentCard.attempt.patterns[0])
        : theme === 'dark'
          ? 'ghost'
          : 'psychic'
    : theme === 'dark'
      ? 'ghost'
      : 'psychic'
  const cardTypePalette = TYPE_PALETTE[cardType]
  const cardDex = currentCard ? getProblemDex(currentCard.attempt.problem.id) : null
  const easeHpDisplay = currentCard ? Math.round(currentCard.ease * 40) : 100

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

      <PageHeroBanner
        title={flavorText ? 'Training' : 'Review queue'}
        subtitle={copy.reviewSubtitle}
        theme={theme}
        stage={stage}
        actions={
          practiceAhead ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setPracticeAhead(false)}
            >
              Back to due only
            </button>
          ) : undefined
        }
      />

      {error && (
        <div className="banner banner-error" role="alert" style={{ marginTop: 18 }}>
          {error}
        </div>
      )}

      {loading ? (
        <div className="empty-state" style={{ marginTop: 24 }}>
          <ThemeSpinner theme={theme} label="Loading due cards..." />
        </div>
      ) : !currentCard ? (
        <div style={{ marginTop: 24 }}>
          <EmptyStateMascot
            theme={theme}
            stage={stage}
            effects={effects}
            heading={copy.reviewEmptyTitle}
            message={
              data?.total_cards === 0
                ? copy.reviewEmptyZero
                : reviewedInSession > 0
                  ? `You reviewed ${reviewedInSession} insight card${reviewedInSession === 1 ? '' : 's'} this session.`
                  : copy.reviewEmptyQueueClear
            }
          >
            {data?.next_due_at && (
              <p className="muted-sm" style={{ margin: 0 }}>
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
          </EmptyStateMascot>
        </div>
      ) : (
        <>
          <PokeDivider label={revealed ? 'TCG Card · Solution Foil' : 'TCG Challenge Card'} />
          <div className="asym-layout review-asym">
            <div className="asym-main review-card-col">
              <div
                key={currentCard.id}
                className={`review-flip-inner ${ratingAnim ? `rate-anim-${ratingAnim}` : ''}`}
              >
                <article
                  className={`tcg-portrait-card ${revealed ? 'tcg-face-revealed' : 'tcg-face-front'} ${
                    revealBurst ? 'review-reveal-burst' : ''
                  }`}
                  style={
                    {
                      '--tcg-type-bg': cardTypePalette.bg,
                      '--tcg-type-fg': cardTypePalette.fg,
                    } as CSSProperties
                  }
                  {...(revealed ? foilHandlers : {})}
                >
                  {effects === 'full' && revealed && <div className="tcg-foil" aria-hidden="true" />}
                  {revealBurst && <div className="review-burst-ring" aria-hidden="true" />}

                  <div className="tcg-card-inner">
                    {/* Top TCG Name Bar */}
                    <header className="tcg-name-bar">
                      <div className="tcg-title-group">
                        <span className="tcg-stage-tag">
                          {currentCard.attempt.problem.difficulty || 'BASIC'}
                        </span>
                        <h2 className="tcg-name">{currentCard.attempt.problem.title}</h2>
                      </div>
                      <div className="tcg-hp-group">
                        <span className="tcg-hp-badge" title={`Ease ${currentCard.ease.toFixed(2)}`}>
                          <small>HP</small> {easeHpDisplay}
                        </span>
                        <EnergySymbolChip
                          type={cardType}
                          label={currentCard.attempt.mistake_type || cardTypePalette.label}
                          size={28}
                        />
                      </div>
                    </header>

                    {/* TCG Artwork Frame */}
                    <div className="tcg-art-window">
                      {cardDex && (
                        <img
                          src={getPokedexArtwork(cardDex.dex)}
                          width={168}
                          height={168}
                          alt={`Assigned creature ${cardDex.code}`}
                          className="tcg-artwork"
                        />
                      )}
                      <div className="tcg-art-caption-strip">
                        <span>{cardDex?.code ?? 'NO. 000'}</span>
                        <span>
                          {currentCard.attempt.problem.platform || 'DSA'} · REPS{' '}
                          {currentCard.repetitions}
                        </span>
                        <OutcomeBadge
                          outcome={currentCard.attempt.outcome}
                          flavorText={flavorText}
                        />
                      </div>
                    </div>

                    {/* Pattern Energy Strip */}
                    <div className="tcg-energy-strip">
                      <div className="tcg-energy-icons">
                        {currentCard.attempt.patterns.length > 0 ? (
                          currentCard.attempt.patterns.map((p) => (
                            <span key={p} className="tcg-pattern-pill">
                              <EnergySymbolChip type={patternToType(p)} label={p} size={22} />
                              <span>{p}</span>
                            </span>
                          ))
                        ) : (
                          <span className="tcg-pattern-pill">
                            <EnergySymbolChip type={cardType} label="General" size={22} />
                            <span>{cardTypePalette.label} Recall</span>
                          </span>
                        )}
                      </div>
                      {currentCard.attempt.problem.url && (
                        <a
                          href={currentCard.attempt.problem.url}
                          target="_blank"
                          rel="noreferrer"
                          className="tcg-problem-link"
                        >
                          Source <ExternalLink size={11} />
                        </a>
                      )}
                    </div>

                    {currentCard.resolve_blind && (
                      <div className="blind-banner tcg-blind-alert">
                        <div className="blind-banner-text">
                          <Flame size={15} />
                          <span>Slipping insight — re-solve blind recommended.</span>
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

                    {/* TCG Attack / Move Box */}
                    <div className="tcg-move-box">
                      <div className="tcg-move-head">
                        <div className="tcg-move-cost">
                          <EnergySymbolChip type={cardType} size={20} />
                          <strong className="tcg-move-name">First Instinct</strong>
                        </div>
                        <span className="tcg-move-dmg">
                          {currentCard.attempt.duration_sec !== null
                            ? formatDuration(currentCard.attempt.duration_sec)
                            : `${Math.round(currentCard.ease * 10)} PWR`}
                        </span>
                      </div>
                      <p className="tcg-move-desc">
                        {currentCard.attempt.first_instinct || (
                          <em className="muted">
                            No first instinct recorded — recall the key insight from memory.
                          </em>
                        )}
                      </p>
                    </div>

                    {/* TCG Card Footer: Reveal CTA on front OR Key Insight on back */}
                    {!revealed ? (
                      <div className="tcg-footer-reveal">
                        <button
                          type="button"
                          className="btn btn-primary review-reveal-btn"
                          onClick={triggerReveal}
                        >
                          <Eye size={16} />
                          Reveal the click
                        </button>
                        <span className="tcg-shortcut-hint">Shortcut: Space or Enter</span>
                      </div>
                    ) : (
                      <div className="tcg-footer-insight">
                        <div className="detail-click-box tcg-click-box">
                          <span className="detail-section-label">
                            <Sparkles size={13} /> Pokédex Key Insight (The Click)
                          </span>
                          <p>{currentCard.attempt.click}</p>
                        </div>

                        {(currentCard.attempt.stuck_reason || currentCard.attempt.mistake_type) && (
                          <div className="tcg-meta-split">
                            {currentCard.attempt.stuck_reason && (
                              <div className="tcg-meta-cell">
                                <span className="detail-section-label">Where it broke</span>
                                <p className="detail-text">{currentCard.attempt.stuck_reason}</p>
                              </div>
                            )}
                            {currentCard.attempt.mistake_type && (
                              <div className="tcg-meta-cell">
                                <span className="detail-section-label">Mistake type</span>
                                <div>
                                  <MistakeTypeChip mistakeType={currentCard.attempt.mistake_type} />
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    <footer className="tcg-card-bottom-bar">
                      <span>EASE {currentCard.ease.toFixed(2)}</span>
                      <span>
                        INT {currentCard.interval_days}d · REPS {currentCard.repetitions}
                      </span>
                    </footer>
                  </div>
                </article>
              </div>

              {revealed &&
                (currentCard.attempt.failed_code || currentCard.attempt.final_code) && (
                  <div className="tcg-codediff-wrap">
                    <CodeDiff
                      failedCode={currentCard.attempt.failed_code}
                      finalCode={currentCard.attempt.final_code}
                    />
                  </div>
                )}
            </div>

            <aside className="asym-side sticky-col review-side-col" aria-label="Training controls">
              <section className="game-panel has-folder-tab review-queue-panel">
                <span className="folder-tab" aria-hidden="true">
                  DUE ENCOUNTERS
                </span>

                <div className="review-belt-row">
                  <div className="pokeball-belt" aria-label={`${dueCount} due cards`}>
                    {Array.from({ length: ballBeltCount }).map((_, idx) => (
                      <img
                        key={idx}
                        src={getItemSprite(idx === 0 ? 'master-ball' : 'poke-ball')}
                        width={26}
                        height={26}
                        alt=""
                        className="pixel-sprite pokeball-belt-ball"
                      />
                    ))}
                    {dueCount > 8 && <span className="belt-overflow">+{dueCount - 8}</span>}
                  </div>
                  <span className="review-counter">
                    {practiceAhead
                      ? `${dueCount} practice`
                      : `${dueCount} due · ${data?.total_cards ?? dueCount} total`}
                  </span>
                </div>

                <div className="review-ring-wrap">
                  <WeeklyCatchRing completedCount={weeklyReviewsCount} />
                  <div className="review-ease-box">
                    <HPBar
                      value={easeToPct(currentCard.ease)}
                      label={`Card Ease ${currentCard.ease.toFixed(2)}`}
                      effects={effects}
                      size="sm"
                    />
                  </div>
                </div>
              </section>

              <section className="game-panel has-folder-tab review-command-panel">
                <span className="folder-tab" aria-hidden="true">
                  TRAINER COMMAND
                </span>

                <div className="review-side-mascot">
                  <div
                    className={`review-mascot-stage ${
                      ratingAnim === 'again'
                        ? 'react-again'
                        : ratingAnim === 'easy'
                          ? 'react-easy'
                          : ''
                    }`}
                  >
                    <img
                      src={mascot.artworkUrl}
                      width={126}
                      height={126}
                      alt={mascot.name}
                      className="review-side-art"
                    />
                    {effects !== 'off' && (
                      <img
                        src={mascot.animatedUrl}
                        width={36}
                        height={36}
                        alt=""
                        aria-hidden="true"
                        className="review-side-sprite pixel-sprite"
                      />
                    )}
                    {ratingAnim === 'again' && (
                      <span className="react-sweat" aria-hidden="true">
                        !
                      </span>
                    )}
                  </div>
                  <p className="review-cmd-prompt">
                    {!revealed
                      ? 'Recall the click first, then press Space or click Reveal.'
                      : 'How clean was your recall? Rate [1–4] to schedule next review.'}
                  </p>
                </div>

                <div className="rating-grid rating-grid-2col">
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

                {!currentCard.resolve_blind && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ width: '100%', justifyContent: 'center', marginTop: 10 }}
                    onClick={() => triggerResolveBlind(currentCard)}
                  >
                    <RotateCcw size={13} />
                    Re-solve this problem blind
                  </button>
                )}
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  )
}
