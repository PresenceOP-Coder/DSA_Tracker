import { useEffect, useState } from 'react'
import { ChevronDown, ChevronUp, HelpCircle } from 'lucide-react'
import { getAISettings, requestHint } from '../api'
import { BattleDialogue } from './BattleDialogue'
import type { Theme } from '../theme/copy'
import type { EffectsLevel } from '../theme/effects'
import type { HintResponse } from '../types'

const LEVEL_NAMES = ['Pattern category', 'Data structure / state', 'Key observation']

interface HintLadderProps {
  title: string
  url: string
  difficulty: string
  firstInstinct: string
  stuckReason: string
  hints: HintResponse[]
  theme?: Theme
  effects?: EffectsLevel
  embedded?: boolean
  refreshToken?: number
  onHintReceived: (hint: HintResponse) => void
}

function HintPip({ filled, theme }: { filled: boolean; theme: Theme }) {
  if (theme === 'dark') {
    return (
      <svg
        width="16"
        height="12"
        viewBox="0 0 18 12"
        className={`hint-pip ${filled ? 'filled' : 'empty'}`}
        aria-hidden="true"
      >
        {filled ? (
          <>
            <path d="M1 6c2.5-4.5 13.5-4.5 16 0-2.5 4.5-13.5 4.5-16 0z" fill="var(--eye-red)" />
            <circle cx="9" cy="6" r="2.2" fill="var(--bg)" />
          </>
        ) : (
          <path d="M2 6h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        )}
      </svg>
    )
  }

  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      className={`hint-pip ${filled ? 'filled' : 'empty'}`}
      aria-hidden="true"
    >
      <ellipse
        cx="10.5"
        cy="4.8"
        rx="3.2"
        ry="2.5"
        transform="rotate(-25 10.5 4.8)"
        fill={filled ? 'var(--primary)' : 'none'}
        stroke={filled ? 'var(--armor-brown)' : 'currentColor'}
        strokeWidth="1.3"
      />
      <path
        d="M8.4 6.9L3 13"
        stroke={filled ? 'var(--armor-brown)' : 'currentColor'}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function HintLadder({
  title,
  url,
  difficulty,
  firstInstinct,
  stuckReason,
  hints,
  theme = 'light',
  effects = 'full',
  embedded = false,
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

  const inner = (
    <>
      <div className="hint-head">
        <button type="button" className="hint-toggle" onClick={() => setOpen((o) => !o)}>
          <HelpCircle size={15} />
          <span>Hint ladder</span>
          <span
            className="hint-led-bank"
            aria-label={`Level ${hints.length} of 3 hints used`}
            title={`Level ${hints.length} / 3 hints used`}
          >
            {[1, 2, 3].map((lvl) => (
              <span
                key={lvl}
                className={`hint-led-light ${lvl <= hints.length ? 'is-lit' : ''}`}
                title={`Hint L${lvl}: ${LEVEL_NAMES[lvl - 1]}`}
              >
                <HintPip filled={lvl <= hints.length} theme={theme} />
              </span>
            ))}
          </span>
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
              <BattleDialogue
                effects={effects}
                messages={hints.map((h) => ({
                  speaker: 'Rotom Coach',
                  label: `L${h.level} · ${h.label}`,
                  text: h.hint,
                }))}
              />
            </div>
          )}
        </div>
      )}
    </>
  )

  if (embedded) {
    return (
      <div className="pokedex-hint-sub" aria-label="Hint ladder">
        {inner}
      </div>
    )
  }

  return (
    <section className="hint-card game-panel has-folder-tab" aria-label="Hint ladder">
      <span className="folder-tab" aria-hidden="true">
        HINT LADDER
      </span>
      {inner}
    </section>
  )
}
