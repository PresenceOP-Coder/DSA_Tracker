import { useCallback, useEffect, useState } from 'react'
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js'
import {
  BarChart3,
  BookOpen,
  History,
  KeyRound,
  Layers,
  LogOut,
  Moon,
  PenLine,
  Sun,
} from 'lucide-react'
import { getAISettings, getAppConfig, getDueReviews, listAttempts, setAuthTokenProvider } from './api'
import { AISettingsModal } from './components/AISettingsModal'
import { AuthGate } from './components/AuthGate'
import { HistoryPage } from './pages/HistoryPage'
import { InsightsPage } from './pages/InsightsPage'
import { LogAttemptPage } from './pages/LogAttemptPage'
import { ReviewPage } from './pages/ReviewPage'
import type { AppConfig, ProblemPrefill } from './types'

type Tab = 'log' | 'review' | 'insights' | 'history'
type Theme = 'light' | 'dark'

const THEME_KEY = 'dsa_journal_theme'

function getInitialTheme(): Theme {
  if (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark') {
    return 'dark'
  }
  try {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved === 'dark' || saved === 'light') return saved
    if (window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark'
  } catch {
    // ignore
  }
  return 'light'
}

export function App() {
  const [theme, setTheme] = useState<Theme>(getInitialTheme)
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [supabase, setSupabase] = useState<SupabaseClient | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [authReady, setAuthReady] = useState(false)

  const [tab, setTab] = useState<Tab>('log')
  const [attemptCount, setAttemptCount] = useState<number>(0)
  const [dueCount, setDueCount] = useState<number>(0)
  const [refreshToken, setRefreshToken] = useState(0)
  const [prefill, setPrefill] = useState<ProblemPrefill | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [aiConfigured, setAiConfigured] = useState(false)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem(THEME_KEY, theme)
    } catch {
      // ignore
    }
  }, [theme])

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
  }, [])

  useEffect(() => {
    let active = true
    let unsub: (() => void) | null = null

    getAppConfig()
      .then(async (cfg) => {
        if (!active) return
        setConfig(cfg)
        if (cfg.auth_enabled && cfg.supabase_url && cfg.supabase_anon_key) {
          const client = createClient(cfg.supabase_url, cfg.supabase_anon_key)
          setSupabase(client)
          setAuthTokenProvider(async () => {
            const { data } = await client.auth.getSession()
            return data.session?.access_token ?? null
          })
          const { data } = await client.auth.getSession()
          if (!active) return
          setSession(data.session)
          const { data: sub } = client.auth.onAuthStateChange((_ev, nextSession) => {
            setSession(nextSession)
            setRefreshToken((n) => n + 1)
          })
          unsub = () => sub.subscription.unsubscribe()
        } else {
          setAuthTokenProvider(null)
        }
      })
      .catch(() => {
        if (active) setConfig({ auth_enabled: false, supabase_url: '', supabase_anon_key: '', ai_enabled: false })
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
      .then((list) => setAttemptCount(list.length))
      .catch(() => {})
    getDueReviews(false)
      .then((res) => setDueCount(res.due_count))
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

  if (!authReady) {
    return (
      <div className="auth-shell">
        <div className="empty-state">Loading journal...</div>
      </div>
    )
  }

  if (config?.auth_enabled && supabase && !session) {
    return <AuthGate supabase={supabase} theme={theme} onToggleTheme={toggleTheme} />
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <BookOpen size={18} className="brand-icon" />
            <span className="brand-name">DSA Mistake Journal</span>
            <span className="brand-badge">v2</span>
          </div>

          <nav className="nav-tabs" aria-label="Primary">
            <button
              type="button"
              className={`nav-tab ${tab === 'log' ? 'active' : ''}`}
              onClick={() => setTab('log')}
            >
              <PenLine size={15} />
              Log attempt
            </button>
            <button
              type="button"
              className={`nav-tab ${tab === 'review' ? 'active' : ''}`}
              onClick={() => setTab('review')}
            >
              <Layers size={15} />
              Review
              {dueCount > 0 && <span className="nav-count nav-count-due">{dueCount}</span>}
            </button>
            <button
              type="button"
              className={`nav-tab ${tab === 'insights' ? 'active' : ''}`}
              onClick={() => setTab('insights')}
            >
              <BarChart3 size={15} />
              Insights
            </button>
            <button
              type="button"
              className={`nav-tab ${tab === 'history' ? 'active' : ''}`}
              onClick={() => setTab('history')}
            >
              <History size={15} />
              History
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
            <button
              type="button"
              className="icon-btn"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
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

      <main className="main-content">
        {tab === 'log' && (
          <LogAttemptPage
            prefill={prefill}
            refreshToken={refreshToken}
            onPrefillConsumed={clearPrefill}
            onCreated={bumpRefresh}
          />
        )}
        {tab === 'review' && (
          <ReviewPage
            refreshToken={refreshToken}
            onReviewed={bumpRefresh}
            onResolveBlind={handleResolveBlind}
          />
        )}
        {tab === 'insights' && <InsightsPage refreshToken={refreshToken} />}
        {tab === 'history' && (
          <HistoryPage refreshToken={refreshToken} onDeleted={bumpRefresh} />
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
