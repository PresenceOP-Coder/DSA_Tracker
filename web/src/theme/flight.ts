import type { Theme } from './copy'
import { prefersReducedMotion, type EffectsLevel } from './effects'

function dispatchLanding() {
  window.dispatchEvent(new CustomEvent('dsa:flight-landed'))
}

/**
 * Launches a themed WAAPI trajectory from the Save attempt button to the Review nav tab.
 * Dark = Shadow Ball orb + trailing mist orb.
 * Light = Teleport concentric ripples + floating star-spoon orb.
 */
export function launchSaveFlight(
  saveEl: HTMLElement | null,
  targetEl: HTMLElement | null,
  theme: Theme,
  effects: EffectsLevel
) {
  window.dispatchEvent(new CustomEvent('dsa:saved'))

  if (effects === 'off' || prefersReducedMotion()) {
    return
  }

  if (effects === 'subtle' || !saveEl || !targetEl || typeof saveEl.animate !== 'function') {
    dispatchLanding()
    return
  }

  const from = saveEl.getBoundingClientRect()
  const to = targetEl.getBoundingClientRect()

  const startX = from.left + from.width / 2
  const startY = from.top + from.height / 2
  const endX = to.left + to.width / 2
  const endY = to.top + to.height / 2

  const dx = endX - startX
  const dy = endY - startY
  const arcLift = Math.max(48, Math.min(110, Math.abs(dx) * 0.16 + 44))
  const midX = dx * 0.45
  const midY = dy * 0.45 - arcLift

  const layer = document.createElement('div')
  layer.className = 'flight-overlay'
  layer.setAttribute('aria-hidden', 'true')

  if (theme === 'light') {
    for (let i = 0; i < 2; i++) {
      const ripple = document.createElement('span')
      ripple.className = `flight-ripple flight-ripple-${i + 1}`
      ripple.style.left = `${startX}px`
      ripple.style.top = `${startY}px`
      layer.appendChild(ripple)
      ripple.animate(
        [
          { transform: 'translate(-50%, -50%) scale(0.4)', opacity: 0.9 },
          { transform: 'translate(-50%, -50%) scale(2.8)', opacity: 0 },
        ],
        {
          duration: 460,
          delay: i * 90,
          easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
          fill: 'forwards',
        }
      )
    }
  } else {
    const trail = document.createElement('span')
    trail.className = 'flight-trail'
    trail.style.left = `${startX}px`
    trail.style.top = `${startY}px`
    layer.appendChild(trail)
    trail.animate(
      [
        { transform: 'translate(-50%, -50%) scale(0.7)', opacity: 0.65 },
        {
          transform: `translate(calc(-50% + ${midX}px), calc(-50% + ${midY}px)) scale(0.95)`,
          opacity: 0.45,
          offset: 0.48,
        },
        {
          transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.25)`,
          opacity: 0,
        },
      ],
      {
        duration: 600,
        delay: 45,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
        fill: 'forwards',
      }
    )
  }

  const orb = document.createElement('span')
  orb.className = `flight-orb ${theme === 'dark' ? 'flight-orb-dark' : 'flight-orb-light'}`
  orb.style.left = `${startX}px`
  orb.style.top = `${startY}px`
  if (theme === 'light') {
    orb.innerHTML =
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.6 6.4L21 11l-6.4 2.6L12 20l-2.6-6.4L3 11l6.4-2.6z"/></svg>'
  }
  layer.appendChild(orb)
  document.body.appendChild(layer)

  const anim = orb.animate(
    [
      { transform: 'translate(-50%, -50%) scale(0.65) rotate(0deg)', opacity: 0.95 },
      {
        transform: `translate(calc(-50% + ${midX}px), calc(-50% + ${midY}px)) scale(1.18) rotate(${theme === 'light' ? '140deg' : '-90deg'})`,
        opacity: 1,
        offset: 0.45,
      },
      {
        transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.45) rotate(${theme === 'light' ? '280deg' : '-180deg'})`,
        opacity: 0.15,
      },
    ],
    {
      duration: 600,
      easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
      fill: 'forwards',
    }
  )

  const cleanup = () => {
    layer.remove()
  }

  anim.onfinish = () => {
    cleanup()
    dispatchLanding()
  }
  anim.oncancel = cleanup
  window.setTimeout(cleanup, 780)
}
