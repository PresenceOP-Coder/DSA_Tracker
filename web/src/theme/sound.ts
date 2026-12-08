import { getInitialSoundEnabled } from './trainerState'

export type SoundKind = 'tick' | 'xp' | 'levelup' | 'catch' | 'fled' | 'evolve'

let audioCtx: AudioContext | null = null

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctx =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) return null
  if (!audioCtx) {
    audioCtx = new Ctx()
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {})
  }
  return audioCtx
}

function tone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  type: OscillatorType = 'square',
  gainPeak = 0.045
) {
  const now = ctx.currentTime + startOffsetSec
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, now)
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec)
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(now)
  osc.stop(now + durationSec + 0.02)
}

export function playBlip(kind: SoundKind) {
  if (!getInitialSoundEnabled()) return
  const ctx = getContext()
  if (!ctx) return

  switch (kind) {
    case 'tick':
      tone(ctx, 680, 0, 0.03, 'square', 0.022)
      break
    case 'xp':
      tone(ctx, 523.25, 0, 0.07, 'square', 0.04)
      tone(ctx, 659.25, 0.06, 0.09, 'square', 0.04)
      break
    case 'levelup':
      tone(ctx, 523.25, 0, 0.08, 'square', 0.05)
      tone(ctx, 659.25, 0.08, 0.08, 'square', 0.05)
      tone(ctx, 783.99, 0.16, 0.08, 'square', 0.05)
      tone(ctx, 1046.5, 0.24, 0.18, 'square', 0.055)
      break
    case 'catch':
      tone(ctx, 587.33, 0, 0.07, 'triangle', 0.05)
      tone(ctx, 783.99, 0.08, 0.07, 'triangle', 0.05)
      tone(ctx, 1046.5, 0.16, 0.18, 'square', 0.05)
      break
    case 'fled':
      tone(ctx, 440, 0, 0.09, 'sawtooth', 0.035)
      tone(ctx, 311.13, 0.08, 0.14, 'sawtooth', 0.035)
      break
    case 'evolve':
      tone(ctx, 440, 0, 0.1, 'square', 0.045)
      tone(ctx, 554.37, 0.1, 0.1, 'square', 0.045)
      tone(ctx, 659.25, 0.2, 0.1, 'square', 0.045)
      tone(ctx, 880, 0.3, 0.24, 'square', 0.055)
      break
  }
}
