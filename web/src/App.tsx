import { useCallback, useEffect, useState } from 'react'
import { createClient, type EmailOtpType, type Session, type SupabaseClient } from '@supabase/supabase-js'
import {
  BarChart3,
  Check,
  History,
  KeyRound,
  Layers,
  LogOut,
  Moon,
  PenLine,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react'
import { getAISettings, getAppConfig, getDueReviews, listAttempts, setAuthTokenProvider } from './api'
import { AISettingsModal } from './components/AISettingsModal'
import { AmbientLayer } from './components/AmbientLayer'
import { AuthGate } from './components/AuthGate'
import { BrandMascotLogo, ThemeSpinner } from './components/Mascots'
import { XPBar } from './components/XPBar'
import { HistoryPage } from './pages/HistoryPage'
import { InsightsPage } from './pages/InsightsPage'
import { LogAttemptPage } from './pages/LogAttemptPage'
import { ReviewPage } from './pages/ReviewPage'
import {
  NAV_LABELS_BASE,
  NAV_LABELS_FLAVOR,
  type Theme,
} from './theme/copy'
import {
  EFFECTS_STORAGE_KEY,
  FLAVOR_STORAGE_KEY,
  getInitialEffects,
  getInitialFlavor,
  getInitialTheme,
  runThemeTransition,
  THEME_STORAGE_KEY,
  type EffectsLevel,
} from './theme/effects'
import { computeTrainerProgress } from './theme/gameConfig'
import {
  getInitialSoundEnabled,
  loadXpTracking,
  setSoundEnabledStorage,
} from './theme/trainerState'
import type { AppConfig, Attempt, ProblemPrefill, ReviewCard } from './types'

type Tab = 'log' | 'review' | 'insights' | 'history'

export function App() {
  const [theme, setTheme] = useState<Theme>(getInitialTheme)
  const [effects, setEffects] = useState<EffectsLevel>(getInitialEffects)
  const [flavorText, setFlavorText] = useState<boolean>(getInitialFlavor)
  const [soundEnabled, setSoundEnabled] = useState<boolean>(getInitialSoundEnabled)
  const [effectsMenuOpen, setEffectsMenuOpen] = useState(false)

  const [config, setConfig] = useState<AppConfig | null>(null)
  const [supabase, setSupabase] = useState<SupabaseClient | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [authNotice, setAuthNotice] = useState<string | null>(null)
  const [authError, setAuthError] = useState<string | null>(null)

  const [tab, setTab] = useState<Tab>('log')
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [reviewCards, setReviewCards] = useState<ReviewCard[]>([])
  const [attemptCount, setAttemptCount] = useState<number>(0)
  const [dueCount, setDueCount] = useState<number>(0)
  const [refreshToken, setRefreshToken] = useState(0)
  const [prefill, setPrefill] = useState<ProblemPrefill | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [aiConfigured, setAiConfigured] = useState(false)
  const [reviewBump, setReviewBump] = useState(false)
  const [timerRunning, setTimerRunning] = useState(() => {
    try {
      const raw = localStorage.getItem('dsa_journal_draft_v1')
      if (!raw) return false
      const parsed = JSON.parse(raw) as { runningSinceMs?: number | null }
      return parsed.runningSinceMs != null
    } catch {
      return false
    }
  })
  const [stuckFlagged, setStuckFlagged] = useState(() => {
    try {
      const raw = localStorage.getItem('dsa_journal_draft_v1')
      if (!raw) return false
      const parsed = JSON.parse(raw) as { stuckEvents?: unknown[] }
      return Array.isArray(parsed.stuckEvents) && parsed.stuckEvents.length > 0
    } catch {
      return false
    }
  })

  useEffect(() => {
    const onTimer = (ev: Event) => {
      const detail = (ev as CustomEvent<{ running: boolean; stuck: boolean }>).detail
      if (!detail) return
      setTimerRunning(detail.running)
      setStuckFlagged(detail.stuck)
    }
    const onStuck = () => setStuckFlagged(true)
    window.addEventListener('dsa:timer-state', onTimer)
    window.addEventListener('dsa:stuck', onStuck)
    return () => {
      window.removeEventListener('dsa:timer-state', onTimer)
      window.removeEventListener('dsa:stuck', onStuck)
    }
  }, [])

  useEffect(() => {
    let tid: number | undefined
    const onLanded = () => {
      setReviewBump(true)
      window.clearTimeout(tid)
      tid = window.setTimeout(() => setReviewBump(false), 320)
    }
    window.addEventListener('dsa:flight-landed', onLanded)
    return () => {
      window.removeEventListener('dsa:flight-landed', onLanded)
      window.clearTimeout(tid)
    }
  }, [])

  useEffect(() => {
    const syncVisibility = () => {
      document.documentElement.dataset.hidden = document.hidden ? 'true' : 'false'
    }
    syncVisibility()
    document.addEventListener('visibilitychange', syncVisibility)
    return () => {
      document.removeEventListener('visibilitychange', syncVisibility)
    }
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme)
    } catch {
      // ignore
    }
  }, [theme])

  useEffect(() => {
    document.documentElement.dataset.effects = effects
    try {
      localStorage.setItem(EFFECTS_STORAGE_KEY, effects)
    } catch {
      // ignore
    }
  }, [effects])

  useEffect(() => {
    try {
      localStorage.setItem(FLAVOR_STORAGE_KEY, String(flavorText))
    } catch {
      // ignore
    }
  }, [flavorText])

  const toggleTheme = useCallback(
    (triggerEl: HTMLElement | null) => {
      const next: Theme = theme === 'dark' ? 'light' : 'dark'
      runThemeTransition(triggerEl, next, effects, () => {
        setTheme(next)
      })
    },
    [effects, theme]
  )

  useEffect(() => {
    let active = true
    let unsub: (() => void) | null = null

    getAppConfig()
      .then(async (cfg) => {
        if (!active) return
        setConfig(cfg)
        if (cfg.auth_enabled && cfg.supabase_url && cfg.supabase_anon_key) {
          const searchParams = new URLSearchParams(window.location.search)
          const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''))
          const confirmType = searchParams.get('type') || hashParams.get('type')
          const tokenHash = searchParams.get('token_hash')
          const hadAuthRedirect = Boolean(
            tokenHash ||
              searchParams.has('code') ||
              hashParams.has('access_token') ||
              confirmType === 'signup' ||
              confirmType === 'email'
          )

          const client = createClient(cfg.supabase_url, cfg.supabase_anon_key)
          setSupabase(client)
          setAuthTokenProvider(async () => {
            const { data } = await client.auth.getSession()
            return data.session?.access_token ?? null
          })

          if (tokenHash && confirmType) {
            const { error: otpErr } = await client.auth.verifyOtp({
              token_hash: tokenHash,
              type: confirmType as EmailOtpType,
            })
            if (otpErr && active) {
              setAuthError(otpErr.message)
              window.history.replaceState({}, '', window.location.pathname)
            }
          }

          const { data } = await client.auth.getSession()
          if (!active) return
          setSession(data.session)
          if (hadAuthRedirect && data.session) {
            setAuthNotice(
              confirmType === 'signup' || confirmType === 'email'
                ? 'Email confirmed! Your account is active and signed in.'
                : 'Signed in successfully.'
            )
            window.history.replaceState({}, '', window.location.pathname)
          }

          const { data: sub } = client.auth.onAuthStateChange((ev, nextSession) => {
            setSession(nextSession)
            setRefreshToken((n) => n + 1)
            if (ev === 'SIGNED_IN' && window.location.hash.includes('access_token=')) {
              setAuthNotice('Email confirmed! Your account is active and signed in.')
              window.history.replaceState({}, '', window.location.pathname)
            }
          })
          unsub = () => sub.subscription.unsubscribe()
        } else {
          setAuthTokenProvider(null)
        }
      })
      .catch(() => {
        if (active) {
          setConfig({
            auth_enabled: false,
            supabase_url: '',
            supabase_anon_key: '',
            ai_enabled: false,
          })
        }
      })
      .finally(() => {
        if (active) setAuthReady(true)
      })

    return () => {
      active = false
      unsub?.()
    }
  }, [])

  const canLoadData = authReady && (!config?.auth_enabled || Boolean(session))

  const refreshCounts = useCallback(() => {
    if (!canLoadData) return
    listAttempts()
      .then((list) => {
        setAttempts(list)
        setAttemptCount(list.length)
      })
      .catch(() => {})
    getDueReviews(true)
      .then((res) => {
        setReviewCards(res.cards)
        setDueCount(res.due_count)
      })
      .catch(() => {})
    getAISettings()
      .then((s) => setAiConfigured(s.configured))
      .catch(() => {})
  }, [canLoadData])

  useEffect(() => {
    refreshCounts()
  }, [refreshCounts, refreshToken])

  const bumpRefresh = useCallback(() => {
    setRefreshToken((n) => n + 1)
  }, [])

  const handleResolveBlind = useCallback((problem: ProblemPrefill) => {
    setPrefill(problem)
    setTab('log')
  }, [])

  const clearPrefill = useCallback(() => {
    setPrefill(null)
  }, [])

  const navLabels = NAV_LABELS_BASE
  void navLabels

  if (!authReady) {
    return (
      <div className="auth-shell">
        <div className="empty-state">
          <ThemeSpinner theme={theme} label="Loading journal..." />
        </div>
      </div>
    )
  }

  if (config?.auth_enabled && supabase && !session) {
    return (
      <AuthGate
        supabase={supabase}
        theme={theme}
        initialError={authError}
        onToggleTheme={toggleTheme}
      />
    )
  }

  const xpTracking = loadXpTracking()
  const trainerProgress = computeTrainerProgress({
    attempts,
    reviewCards,
    extraReviewBonusXp: xpTracking.extraReviewBonusXp,
    goodOrEasyCount: xpTracking.goodOrEasyCount,
    weeklyReviewsCount: xpTracking.weeklyReviewTimestamps.length,
  })

  return (
    <div className="app-shell">
      <AmbientLayer theme={theme} effects={effects} stage={trainerProgress.stage} />
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <div className="pokedex-hardware" aria-label="Pokédex hardware indicators">
              <span className="pokedex-lens" aria-hidden="true">
                <span className="pokedex-lens-shine" />
              </span>
              <div className="pokedex-leds">
                <span
                  className={`pokedex-led led-red ${stuckFlagged ? 'is-lit' : ''}`}
                  title={stuckFlagged ? 'Stuck flagged' : 'No stuck flags'}
                  aria-label={stuckFlagged ? 'Stuck flagged' : 'No stuck flags'}
                />
                <span
                  className={`pokedex-led led-yellow ${dueCount > 0 ? 'is-lit' : ''}`}
                  title={dueCount > 0 ? `${dueCount} reviews due` : 'No reviews due'}
                  aria-label={dueCount > 0 ? `${dueCount} reviews due` : 'No reviews due'}
                />
                <span
                  className={`pokedex-led led-green ${timerRunning ? 'is-lit' : ''}`}
                  title={timerRunning ? 'Timer running' : 'Timer paused'}
                  aria-label={timerRunning ? 'Timer running' : 'Timer paused'}
                />
              </div>
            </div>
            <BrandMascotLogo theme={theme} stage={trainerProgress.stage} />
            <span className="brand-name">DSA Mistake Journal</span>
          </div>

          <nav className="nav-tabs" aria-label="Primary">
            <button
              type="button"
              className={`nav-tab ${tab === 'log' ? 'active' : ''}`}
              onClick={() => setTab('log')}
              title={NAV_LABELS_BASE.log}
              aria-label={NAV_LABELS_BASE.log}
            >
              <PenLine size={14} />
              <span className="nav-tab-copy">
                <span className="nav-tab-main">{NAV_LABELS_BASE.log}</span>
                {flavorText && <span className="nav-tab-sub">{NAV_LABELS_FLAVOR.log}</span>}
              </span>
            </button>
            <button
              type="button"
              data-review-nav="true"
              className={`nav-tab ${tab === 'review' ? 'active' : ''} ${reviewBump ? 'nav-tab-bump' : ''}`}
              onClick={() => setTab('review')}
              title={NAV_LABELS_BASE.review}
              aria-label={NAV_LABELS_BASE.review}
            >
              <Layers size={14} />
              <span className="nav-tab-copy">
                <span className="nav-tab-main">{NAV_LABELS_BASE.review}</span>
                {flavorText && <span className="nav-tab-sub">{NAV_LABELS_FLAVOR.review}</span>}
              </span>
              {dueCount > 0 && <span className="nav-count nav-count-due">{dueCount}</span>}
            </button>
            <button
              type="button"
              className={`nav-tab ${tab === 'insights' ? 'active' : ''}`}
              onClick={() => setTab('insights')}
              title={NAV_LABELS_BASE.insights}
              aria-label={NAV_LABELS_BASE.insights}
            >
              <BarChart3 size={14} />
              <span className="nav-tab-copy">
                <span className="nav-tab-main">{NAV_LABELS_BASE.insights}</span>
                {flavorText && <span className="nav-tab-sub">{NAV_LABELS_FLAVOR.insights}</span>}
              </span>
            </button>
            <button
              type="button"
              className={`nav-tab ${tab === 'history' ? 'active' : ''}`}
              onClick={() => setTab('history')}
              title={NAV_LABELS_BASE.history}
              aria-label={NAV_LABELS_BASE.history}
            >
              <History size={14} />
              <span className="nav-tab-copy">
                <span className="nav-tab-main">{NAV_LABELS_BASE.history}</span>
                {flavorText && <span className="nav-tab-sub">{NAV_LABELS_FLAVOR.history}</span>}
              </span>
              {attemptCount > 0 && <span className="nav-count">{attemptCount}</span>}
            </button>
          </nav>

          <div className="user-bar">
            <button
              type="button"
              className="btn btn-secondary btn-sm ai-key-btn"
              onClick={() => setSettingsOpen(true)}
              title="Configure your personal AI API key (Claude, OpenAI, or Gemini)"
            >
              <KeyRound size={14} />
              AI Key
              <span className={`ai-dot ${aiConfigured ? 'on' : ''}`} />
            </button>

            <div className="effects-wrap">
              <button
                type="button"
                className="icon-btn"
                onClick={() => setEffectsMenuOpen((o) => !o)}
                title={`Effects: ${effects}`}
                aria-label="Appearance and effects settings"
                aria-expanded={effectsMenuOpen}
              >
                <SlidersHorizontal size={16} />
              </button>

              {effectsMenuOpen && (
                <div className="effects-popover" role="region" aria-label="Visual preferences">
                  <div className="field">
                    <span className="effects-popover-title">Effects</span>
                    <div className="pill-group">
                      {(['full', 'subtle', 'off'] as EffectsLevel[]).map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          className={`pill pill-compact ${effects === lvl ? 'pill-selected' : ''}`}
                          onClick={() => setEffects(lvl)}
                        >
                          {lvl === 'full' ? 'Full' : lvl === 'subtle' ? 'Subtle' : 'Off'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={flavorText}
                      onChange={(e) => setFlavorText(e.target.checked)}
                    />
                    <span>Pokédex flavor labels</span>
                  </label>

                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={soundEnabled}
                      onChange={(e) => {
                        setSoundEnabled(e.target.checked)
                        setSoundEnabledStorage(e.target.checked)
                      }}
                    />
                    <span>8-bit sound blips</span>
                  </label>
                </div>
              )}
            </div>

            <button
              type="button"
              className="icon-btn"
              onClick={(e) => toggleTheme(e.currentTarget)}
              title={
                theme === 'dark' ? 'Switch to Alakazam light theme' : 'Switch to Gengar dark theme'
              }
              aria-label="Toggle color theme"
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            {config?.auth_enabled && session && supabase && (
              <>
                <span className="muted-sm user-email">{session.user.email}</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => void supabase.auth.signOut()}
                  title="Sign out"
                >
                  <LogOut size={14} />
                  Sign out
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <XPBar progress={trainerProgress} theme={theme} effects={effects} />

      <main className="main-content">
        {authNotice && (
          <div className="page-container" style={{ marginBottom: 14 }}>
            <div className="banner banner-success" role="status" style={{ justifyContent: 'space-between' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Check size={16} />
                {authNotice}
              </span>
              <button
                type="button"
                className="icon-btn"
                aria-label="Dismiss notification"
                onClick={() => setAuthNotice(null)}
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}
        {tab === 'log' && (
          <LogAttemptPage
            key="log"
            prefill={prefill}
            attempts={attempts}
            refreshToken={refreshToken}
            theme={theme}
            effects={effects}
            stage={trainerProgress.stage}
            flavorText={flavorText}
            onPrefillConsumed={clearPrefill}
            onCreated={bumpRefresh}
          />
        )}
        {tab === 'review' && (
          <ReviewPage
            key="review"
            refreshToken={refreshToken}
            theme={theme}
            effects={effects}
            stage={trainerProgress.stage}
            weeklyReviewsCount={trainerProgress.weeklyReviewsCount}
            flavorText={flavorText}
            onReviewed={bumpRefresh}
            onResolveBlind={handleResolveBlind}
          />
        )}
        {tab === 'insights' && (
          <InsightsPage
            key="insights"
            refreshToken={refreshToken}
            theme={theme}
            effects={effects}
            flavorText={flavorText}
            trainerProgress={trainerProgress}
          />
        )}
        {tab === 'history' && (
          <HistoryPage
            key="history"
            refreshToken={refreshToken}
            theme={theme}
            effects={effects}
            stage={trainerProgress.stage}
            redemptionProblemIds={trainerProgress.redemptionProblemIds}
            flavorText={flavorText}
            onDeleted={bumpRefresh}
          />
        )}
      </main>

      <AISettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onChanged={(s) => {
          setAiConfigured(s.configured)
          bumpRefresh()
        }}
      />
    </div>
  )
}

export default App
