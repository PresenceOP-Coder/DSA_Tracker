import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Lock, Moon, Sun } from 'lucide-react'
import type { Theme } from '../theme/copy'
import { BrandMascotLogo } from './Mascots'

interface AuthGateProps {
  supabase: SupabaseClient
  theme: Theme
  onToggleTheme: (el: HTMLElement | null) => void
}

export function AuthGate({ supabase, theme, onToggleTheme }: AuthGateProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [resending, setResending] = useState(false)
  const [canResend, setCanResend] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  useEffect(() => {
    const queryParams = new URLSearchParams(window.location.search)
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    const errDesc =
      queryParams.get('error_description') ||
      hashParams.get('error_description') ||
      queryParams.get('error') ||
      hashParams.get('error')
    if (errDesc) {
      setError(errDesc.replace(/\+/g, ' '))
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setInfo(null)
    setCanResend(false)
    setLoading(true)
    try {
      if (mode === 'signin') {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password })
        if (err) {
          if (err.message.toLowerCase().includes('not confirmed')) {
            setCanResend(true)
          }
          throw err
        }
      } else {
        const { data, error: err } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin },
        })
        if (err) throw err
        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          setError('An account with this email already exists. Try signing in or using GitHub / Google.')
          return
        }
        if (!data.session) {
          setCanResend(true)
          setInfo('Check your email for a confirmation link (check spam too), then sign in.')
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed')
    } finally {
      setLoading(false)
    }
  }

  const handleResendConfirmation = async () => {
    if (!email.trim()) {
      setError('Enter your email address first so we know where to resend the link.')
      return
    }
    setError(null)
    setInfo(null)
    setResending(true)
    try {
      const { error: err } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: { emailRedirectTo: window.location.origin },
      })
      if (err) throw err
      setInfo('Confirmation email resent. Check your inbox and spam folder.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend confirmation email')
    } finally {
      setResending(false)
    }
  }

  const handleOAuth = async (provider: 'google' | 'github') => {
    setError(null)
    const { error: err } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: window.location.origin },
    })
    if (err) setError(err.message)
  }

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-brand" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
            <BrandMascotLogo theme={theme} />
            <h1 className="auth-title">DSA Mistake Journal</h1>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={(e) => onToggleTheme(e.currentTarget)}
            title={theme === 'dark' ? 'Switch to Alakazam light theme' : 'Switch to Gengar dark theme'}
            aria-label="Toggle color theme"
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>
        <p className="muted auth-sub">
          Log the click, not the problem. Sign in to keep your attempts, reviews, and insights synced.
        </p>

        {error && <div className="banner banner-error">{error}</div>}
        {info && <div className="banner banner-success">{info}</div>}
        {canResend && (
          <div style={{ marginBottom: 12, textAlign: 'right' }}>
            <button
              type="button"
              className="link-btn"
              disabled={resending}
              onClick={() => void handleResendConfirmation()}
            >
              {resending ? 'Resending...' : 'Resend confirmation email'}
            </button>
          </div>
        )}

        <form className="auth-form" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="auth-email" className="label">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              className="input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </div>

          <div className="field">
            <label htmlFor="auth-password" className="label">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
            />
          </div>

          <button type="submit" className="btn btn-primary auth-submit" disabled={loading}>
            <Lock size={14} />
            {loading ? 'Working...' : mode === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <div className="auth-divider">
          <span>or continue with</span>
        </div>

        <div className="oauth-row">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void handleOAuth('github')}
          >
            GitHub
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void handleOAuth('google')}
          >
            Google
          </button>
        </div>

        <div className="auth-switch">
          {mode === 'signin' ? (
            <>
              New here?{' '}
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  setMode('signup')
                  setError(null)
                  setInfo(null)
                }}
              >
                Create an account
              </button>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  setMode('signin')
                  setError(null)
                  setInfo(null)
                }}
              >
                Sign in
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
