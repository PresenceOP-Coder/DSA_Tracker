import { useEffect, useState } from 'react'
import { ChevronDown, ChevronUp, HelpCircle } from 'lucide-react'
import { getAISettings, requestHint } from '../api'
import type { HintResponse } from '../types'

const LEVEL_NAMES = ['Pattern category', 'Data structure / state', 'Key observation']

interface HintLadderProps {
  title: string
  url: string
  difficulty: string
  firstInstinct: string
  stuckReason: string
  hints: HintResponse[]
  refreshToken?: number
  onHintReceived: (hint: HintResponse) => void
}

export function HintLadder({
  title,
  url,
  difficulty,
  firstInstinct,
  stuckReason,
  hints,
  refreshToken,
  onHintReceived,
}: HintLadderProps) {
  const [open, setOpen] = useState(hints.length > 0)
  const [aiEnabled, setAiEnabled] = useState<boolean | null>(null)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    getAISettings()
      .then((s) => setAiEnabled(s.configured))
      .catch(() => setAiEnabled(false))
  }, [refreshToken])

  const nextLevel = hints.length + 1
  const canRequestNext = nextLevel <= 3 && (title.trim() !== '' || url.trim() !== '')

  const handleGetHint = async () => {
    if (!canRequestNext || loading) return
    setLoading(true)
    setErr(null)
    try {
      const resp = await requestHint({
        title: title.trim(),
        url: url.trim(),
        difficulty,
        first_instinct: firstInstinct.trim(),
        stuck_reason: stuckReason.trim(),
        level: nextLevel as 1 | 2 | 3,
        previous_hints: hints.map((h) => h.hint),
      })
      onHintReceived(resp)
      setOpen(true)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to fetch hint')
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="hint-card" aria-label="Hint ladder">
      <div className="hint-head">
        <button type="button" className="hint-toggle" onClick={() => setOpen((o) => !o)}>
          <HelpCircle size={15} />
          <span>Hint ladder</span>
          {hints.length > 0 && (
            <span className="meta-tag diff-medium">Level {hints.length} / 3 used</span>
          )}
          {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </button>

        {nextLevel <= 3 && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={!canRequestNext || loading || aiEnabled === false}
            onClick={() => void handleGetHint()}
            title={
              aiEnabled === false
                ? 'Set ANTHROPIC_API_KEY to enable progressive hints'
                : !canRequestNext
                  ? 'Enter a problem title or URL first'
                  : `Get Level ${nextLevel} hint (${LEVEL_NAMES[nextLevel - 1]})`
            }
          >
            {loading
              ? 'Thinking...'
              : `Hint ${nextLevel}/3: ${LEVEL_NAMES[nextLevel - 1]}`}
          </button>
        )}
      </div>

      {open && (
        <div className="hint-body">
          {aiEnabled === false && hints.length === 0 && (
            <p className="muted-sm" style={{ margin: 0 }}>
              Add your Anthropic, OpenAI, or Gemini API key via the <strong>AI Key</strong> button
              in the top bar to unlock 3-level non-spoiler hints.
            </p>
          )}
          {err && <div className="banner banner-error">{err}</div>}
          {hints.length > 0 && (
            <div className="hint-steps">
              {hints.map((h) => (
                <div key={h.level} className="hint-step">
                  <span className="hint-level-tag">
                    L{h.level} · {h.label}
                  </span>
                  <p>{h.hint}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
