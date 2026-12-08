import { useEffect, useState } from 'react'
import { KeyRound, ShieldCheck, Trash2, X } from 'lucide-react'
import { deleteAISettings, getAISettings, saveAISettings } from '../api'
import type { AIProvider, AISettingsStatus } from '../types'

const PROVIDERS: {
  id: AIProvider
  label: string
  placeholder: string
  defaultModel: string
}[] = [
  {
    id: 'anthropic',
    label: 'Anthropic (Claude)',
    placeholder: 'sk-ant-...',
    defaultModel: 'claude-sonnet-4-20250514',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    placeholder: 'sk-...',
    defaultModel: 'gpt-4o-mini',
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    placeholder: 'AIza...',
    defaultModel: 'gemini-2.5-flash',
  },
]

interface AISettingsModalProps {
  open: boolean
  onClose: () => void
  onChanged: (status: AISettingsStatus) => void
}

export function AISettingsModal({ open, onClose, onChanged }: AISettingsModalProps) {
  const [status, setStatus] = useState<AISettingsStatus | null>(null)
  const [provider, setProvider] = useState<AIProvider>('anthropic')
  const [apiKey, setApiKey] = useState('')
  const [model, setModel] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setSuccess(null)
    setApiKey('')
    getAISettings()
      .then((s) => {
        setStatus(s)
        setProvider(s.provider || 'anthropic')
        setModel(s.source === 'user' ? s.model : '')
      })
      .catch(() => {})
  }, [open])

  if (!open) return null

  const activeMeta = PROVIDERS.find((p) => p.id === provider) ?? PROVIDERS[0]

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSuccess(null)
    if (!apiKey.trim()) {
      setError('Paste an API key to save.')
      return
    }
    setSaving(true)
    try {
      const updated = await saveAISettings({
        provider,
        api_key: apiKey.trim(),
        model: model.trim(),
      })
      setStatus(updated)
      setApiKey('')
      setSuccess(`Saved ${activeMeta.label} key (${updated.masked_key}).`)
      onChanged(updated)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save API key')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    setError(null)
    setSuccess(null)
    setSaving(true)
    try {
      const updated = await deleteAISettings()
      setStatus(updated)
      setModel('')
      setSuccess('Personal API key removed.')
      onChanged(updated)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove key')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="AI Settings">
      <div className="modal-card">
        <div className="modal-head">
          <div className="ai-title-wrap">
            <KeyRound size={17} />
            <h2>AI Key Settings (BYOK)</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>

        <p className="muted-sm" style={{ margin: '6px 0 14px' }}>
          Bring your own API key to enable Click Critic, progressive hints, and weekly reports.
          Keys are encrypted on the backend and never sent back to the browser.
        </p>

        {status && (
          <div className="settings-status-box">
            <ShieldCheck size={15} />
            <div>
              {status.source === 'user' ? (
                <span>
                  Using your personal <strong>{status.provider}</strong> key (
                  <code>{status.masked_key}</code>) · Model: <code>{status.model}</code>
                </span>
              ) : status.source === 'server' ? (
                <span>
                  Using server-configured key (<code>{status.model}</code>). Add your own below to
                  bypass shared daily limits.
                </span>
              ) : (
                <span>No AI key configured yet.</span>
              )}
            </div>
          </div>
        )}

        {error && <div className="banner banner-error">{error}</div>}
        {success && <div className="banner banner-success">{success}</div>}

        <form className="auth-form" onSubmit={handleSave}>
          <div className="field">
            <label className="label">Provider</label>
            <div className="pill-group">
              {PROVIDERS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`pill ${provider === p.id ? 'pill-selected' : ''}`}
                  onClick={() => {
                    setProvider(p.id)
                    setModel('')
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label htmlFor="byok-key" className="label">
              API key
            </label>
            <input
              id="byok-key"
              type="password"
              autoComplete="off"
              className="input"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={activeMeta.placeholder}
            />
          </div>

          <div className="field">
            <label htmlFor="byok-model" className="label">
              Model (optional)
            </label>
            <input
              id="byok-model"
              type="text"
              className="input"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder={`Default: ${activeMeta.defaultModel}`}
            />
          </div>

          <div className="modal-actions">
            {status?.source === 'user' ? (
              <button
                type="button"
                className="btn btn-stuck btn-sm"
                disabled={saving}
                onClick={() => void handleDelete()}
              >
                <Trash2 size={14} /> Remove key
              </button>
            ) : (
              <span />
            )}

            <div className="form-actions-right">
              <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
                Close
              </button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                {saving ? 'Saving...' : 'Save key'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
