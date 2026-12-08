import type React from 'react'
import { prefersReducedMotion, type EffectsLevel } from './effects'

const supportsFinePointer = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(hover: hover) and (pointer: fine)').matches

export function getTiltHandlers(effects: EffectsLevel) {
  if (effects !== 'full' || prefersReducedMotion() || !supportsFinePointer()) {
    return {}
  }

  return {
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const el = e.currentTarget
      const rect = el.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      const px = (e.clientX - rect.left) / rect.width
      const py = (e.clientY - rect.top) / rect.height
      const rx = ((0.5 - py) * 12).toFixed(2) // max +-6 deg
      const ry = ((px - 0.5) * 12).toFixed(2)
      el.style.setProperty('--tilt-rx', `${rx}deg`)
      el.style.setProperty('--tilt-ry', `${ry}deg`)
      el.style.setProperty('--glare-x', `${Math.round(px * 100)}%`)
      el.style.setProperty('--glare-y', `${Math.round(py * 100)}%`)
      el.style.setProperty('--glare-opacity', '1')
    },
    onPointerLeave: (e: React.PointerEvent<HTMLElement>) => {
      const el = e.currentTarget
      el.style.removeProperty('--tilt-rx')
      el.style.removeProperty('--tilt-ry')
      el.style.setProperty('--glare-opacity', '0')
    },
  }
}
