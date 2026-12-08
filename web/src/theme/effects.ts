import type { Theme } from './copy'

export type EffectsLevel = 'full' | 'subtle' | 'off'

export const THEME_STORAGE_KEY = 'dsa_journal_theme'
export const EFFECTS_STORAGE_KEY = 'dsa_journal_effects'
export const FLAVOR_STORAGE_KEY = 'dsa_journal_flavor'

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function getInitialTheme(): Theme {
  if (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark') {
    return 'dark'
  }
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY)
    if (saved === 'dark' || saved === 'light') return saved
    if (window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark'
  } catch {
    // ignore
  }
  return 'light'
}

export function getInitialEffects(): EffectsLevel {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.dataset.effects
    if (attr === 'full' || attr === 'subtle' || attr === 'off') return attr
  }
  try {
    const saved = localStorage.getItem(EFFECTS_STORAGE_KEY)
    if (saved === 'full' || saved === 'subtle' || saved === 'off') return saved
  } catch {
    // ignore
  }
  return prefersReducedMotion() ? 'off' : 'full'
}

export function getInitialFlavor(): boolean {
  try {
    const saved = localStorage.getItem(FLAVOR_STORAGE_KEY)
    if (saved === 'false') return false
    if (saved === 'true') return true
  } catch {
    // ignore
  }
  return true
}

/**
 * Circular clip-path View Transition expanding from the toggle button's center.
 * Falls back to an instant state swap when unsupported or Effects === 'off'.
 */
export function runThemeTransition(
  triggerEl: HTMLElement | null,
  nextTheme: Theme,
  effects: EffectsLevel,
  applyTheme: () => void
) {
  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => { finished: Promise<void> }
  }

  if (
    effects === 'off' ||
    prefersReducedMotion() ||
    typeof doc.startViewTransition !== 'function'
  ) {
    applyTheme()
    return
  }

  const rect = triggerEl?.getBoundingClientRect()
  const cx = rect ? rect.left + rect.width / 2 : window.innerWidth / 2
  const cy = rect ? rect.top + rect.height / 2 : 24

  const root = document.documentElement
  root.style.setProperty('--tx', `${Math.round(cx)}px`)
  root.style.setProperty('--ty', `${Math.round(cy)}px`)
  root.dataset.vtTarget = nextTheme

  const transition = doc.startViewTransition(() => {
    root.dataset.theme = nextTheme
    applyTheme()
  })

  void transition.finished.finally(() => {
    delete root.dataset.vtTarget
  })
}
