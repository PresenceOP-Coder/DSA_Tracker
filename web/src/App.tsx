import { useCallback, useEffect, useState } from 'react'
import { BarChart3, BookOpen, History, Layers, PenLine } from 'lucide-react'
import { getDueReviews, listAttempts } from './api'
import { HistoryPage } from './pages/HistoryPage'
import { InsightsPage } from './pages/InsightsPage'
import { LogAttemptPage } from './pages/LogAttemptPage'
import { ReviewPage } from './pages/ReviewPage'
import type { ProblemPrefill } from './types'

type Tab = 'log' | 'review' | 'insights' | 'history'

export function App() {
  const [tab, setTab] = useState<Tab>('log')
  const [attemptCount, setAttemptCount] = useState<number>(0)
  const [dueCount, setDueCount] = useState<number>(0)
  const [refreshToken, setRefreshToken] = useState(0)
  const [prefill, setPrefill] = useState<ProblemPrefill | null>(null)

  const refreshCounts = useCallback(() => {
    listAttempts()
      .then((list) => setAttemptCount(list.length))
      .catch(() => {})
    getDueReviews(false)
      .then((res) => setDueCount(res.due_count))
      .catch(() => {})
  }, [])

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

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <BookOpen size={18} className="brand-icon" />
            <span className="brand-name">DSA Mistake Journal</span>
            <span className="brand-badge">v2 · Phase 4</span>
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
        </div>
      </header>

      <main className="main-content">
        {tab === 'log' && (
          <LogAttemptPage
            prefill={prefill}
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
    </div>
  )
}

export default App
