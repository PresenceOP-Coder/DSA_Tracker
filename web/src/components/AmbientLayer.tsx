import { useEffect, useRef, useState } from 'react'
import type { Theme } from '../theme/copy'
import type { EffectsLevel } from '../theme/effects'

interface AmbientLayerProps {
  theme: Theme
  effects: EffectsLevel
}

const TWINKLE_DOTS = [
  { left: '8%', top: '16%', delay: '0s', dur: '3.6s' },
  { left: '22%', top: '12%', delay: '1.1s', dur: '4.2s' },
  { left: '38%', top: '20%', delay: '0.5s', dur: '3.9s' },
  { left: '54%', top: '10%', delay: '1.8s', dur: '4.5s' },
  { left: '72%', top: '18%', delay: '0.9s', dur: '3.4s' },
  { left: '88%', top: '14%', delay: '2.2s', dur: '4.0s' },
  { left: '14%', top: '52%', delay: '1.4s', dur: '4.6s' },
  { left: '84%', top: '48%', delay: '0.3s', dur: '3.8s' },
  { left: '26%', top: '82%', delay: '2.0s', dur: '4.3s' },
  { left: '68%', top: '78%', delay: '0.7s', dur: '3.7s' },
]

export function AmbientLayer({ theme, effects }: AmbientLayerProps) {
  const [paused, setPaused] = useState(() =>
    typeof document !== 'undefined' ? document.hidden : false
  )
  const [inputFocused, setInputFocused] = useState(false)
  const [blinking, setBlinking] = useState(false)
  const [mood, setMood] = useState<'idle' | 'stuck' | 'saved'>('idle')
  const leftPupilRef = useRef<SVGCircleElement>(null)
  const rightPupilRef = useRef<SVGCircleElement>(null)

  // Pause all ambient animations when document is hidden
  useEffect(() => {
    const onVis = () => setPaused(document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  // Fade Gengar peeker while typing in any input/textarea
  useEffect(() => {
    if (effects !== 'full' || theme !== 'dark') return
    const isField = (el: EventTarget | null) =>
      el instanceof HTMLInputElement ||
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement

    const onFocusIn = (e: FocusEvent) => {
      if (isField(e.target)) setInputFocused(true)
    }
    const onFocusOut = () => {
      const active = document.activeElement
      setInputFocused(isField(active))
    }
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', onFocusOut)
    return () => {
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', onFocusOut)
    }
  }, [effects, theme])

  // Pointer tracking for Gengar peeker (rAF-throttled)
  useEffect(() => {
    if (effects !== 'full' || theme !== 'dark' || paused) return
    let rafId = 0
    let latestX = window.innerWidth / 2
    let latestY = window.innerHeight / 2

    const applyPupils = () => {
      rafId = 0
      const anchorX = window.innerWidth - 44
      const anchorY = window.innerHeight - 40
      const dx = latestX - anchorX
      const dy = latestY - anchorY
      const dist = Math.hypot(dx, dy) || 1
      const maxOffset = 2.6
      const ox = (dx / dist) * Math.min(maxOffset, dist / 90)
      const oy = (dy / dist) * Math.min(maxOffset, dist / 90)
      const t = `translate(${ox.toFixed(2)}px, ${oy.toFixed(2)}px)`
      if (leftPupilRef.current) leftPupilRef.current.style.transform = t
      if (rightPupilRef.current) rightPupilRef.current.style.transform = t
    }

    const onMove = (e: PointerEvent) => {
      latestX = e.clientX
      latestY = e.clientY
      if (!rafId) {
        rafId = window.requestAnimationFrame(applyPupils)
      }
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onMove)
      if (rafId) window.cancelAnimationFrame(rafId)
    }
  }, [effects, theme, paused])

  // Random 4-7s blink for Gengar peeker
  useEffect(() => {
    if (effects !== 'full' || theme !== 'dark' || paused) return
    let timeoutId = 0
    let blinkTimeoutId = 0

    const scheduleBlink = () => {
      const waitMs = 4000 + Math.random() * 3000
      timeoutId = window.setTimeout(() => {
        setBlinking(true)
        blinkTimeoutId = window.setTimeout(() => {
          setBlinking(false)
          scheduleBlink()
        }, 160)
      }, waitMs)
    }
    scheduleBlink()

    return () => {
      window.clearTimeout(timeoutId)
      window.clearTimeout(blinkTimeoutId)
    }
  }, [effects, theme, paused])

  // React to stuck (1s eye-red widen) and save (1.2s fanged grin) events
  useEffect(() => {
    if (effects !== 'full' || theme !== 'dark') return
    let timer = 0
    const onStuck = () => {
      window.clearTimeout(timer)
      setMood('stuck')
      timer = window.setTimeout(() => setMood('idle'), 1000)
    }
    const onSaved = () => {
      window.clearTimeout(timer)
      setMood('saved')
      timer = window.setTimeout(() => setMood('idle'), 1200)
    }
    window.addEventListener('dsa:stuck', onStuck)
    window.addEventListener('dsa:saved', onSaved)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('dsa:stuck', onStuck)
      window.removeEventListener('dsa:saved', onSaved)
    }
  }, [effects, theme])

  if (effects !== 'full') {
    return null
  }

  if (theme === 'dark') {
    return (
      <div
        className={`ambient-root ${paused ? 'ambient-paused' : ''}`}
        aria-hidden="true"
      >
        {/* Ambient layer 1 & 2: two drifting blurred violet gradients */}
        <div className="gengar-mist gengar-mist-a" />
        <div className="gengar-mist gengar-mist-b" />

        {/* Ambient layer 3: Gengar peeker in bottom-right */}
        <div
          className={`gengar-peeker ${inputFocused ? 'dimmed' : ''} ${
            mood === 'stuck' ? 'is-stuck' : mood === 'saved' ? 'is-saved' : ''
          }`}
        >
          <svg viewBox="0 0 64 48" width="56" height="42">
            <g className={`peeker-eyes ${blinking ? 'blinking' : ''}`}>
              <path d="M10 14 27 20 12 25Z" fill="var(--eye-red)" />
              <path d="M54 14 37 20 52 25Z" fill="var(--eye-red)" />
              <circle ref={leftPupilRef} cx="17" cy="20" r="2.2" fill="var(--bg)" />
              <circle ref={rightPupilRef} cx="47" cy="20" r="2.2" fill="var(--bg)" />
            </g>
            {mood === 'saved' && (
              <g className="peeker-grin">
                <path
                  d="M15 31c7 8 27 8 34 0-5 4-29 4-34 0Z"
                  fill="var(--fang-white)"
                  stroke="var(--fang-white)"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
                <path d="M23 32v4M32 33v4M41 32v4" stroke="var(--bg)" strokeWidth="1.3" />
              </g>
            )}
          </svg>
        </div>
      </div>
    )
  }

  // Light / Alakazam: breathing aura + ~10 CSS-only twinkling dots (2 ambient layers)
  return (
    <div
      className={`ambient-root ${paused ? 'ambient-paused' : ''}`}
      aria-hidden="true"
    >
      <div className="alakazam-aura" />
      <div className="alakazam-twinkles">
        {TWINKLE_DOTS.map((d, i) => (
          <span
            key={i}
            className="twinkle-dot"
            style={{
              left: d.left,
              top: d.top,
              animationDelay: d.delay,
              animationDuration: d.dur,
            }}
          />
        ))}
      </div>
    </div>
  )
}
