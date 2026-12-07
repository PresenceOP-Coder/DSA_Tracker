import { useEffect, useState } from 'react'
import { BookOpen, History, PenLine } from 'lucide-react'
import { listAttempts } from './api'
import { HistoryPage } from './pages/HistoryPage'
import { LogAttemptPage } from './pages/LogAttemptPage'

type Tab = 'log' | 'history'

export function App() {
  const [tab, setTab] = useState<Tab>('log')
  const [attemptCount, setAttemptCount] = useState<number>(0)
  const [refreshToken, setRefreshToken] = useState(0)

  const refreshCount = () => {
    listAttempts()
      .then((list) => setAttemptCount(list.length))
      .catch(() => {})
  }

  useEffect(() => {
    refreshCount()
  }, [refreshToken])

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <BookOpen size={18} className="brand-icon" />
            <span className="brand-name">DSA Mistake Journal</span>
            <span className="brand-badge">v1 · Phase 1</span>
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
        {tab === 'log' ? (
          <LogAttemptPage
            onCreated={() => {
              setRefreshToken((n) => n + 1)
            }}
          />
        ) : (
          <HistoryPage
            refreshToken={refreshToken}
            onDeleted={() => {
              setRefreshToken((n) => n + 1)
            }}
          />
        )}
      </main>
    </div>
  )
}

export default App
