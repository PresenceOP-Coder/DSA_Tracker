import type { Outcome } from '../types'
import type { Theme } from './copy'
import { prefersReducedMotion, type EffectsLevel } from './effects'
import { getItemSprite } from './pokemonAssets'
import { playBlip } from './sound'

function dispatchLanding() {
  window.dispatchEvent(new CustomEvent('dsa:flight-landed'))
}

/**
 * Runs the non-blocking catch/seen/fled sequence near the Save button (< 1.6s total)
 * followed by the curved orb-to-Review flight. Skippable anytime with Escape.
 */
export function launchSaveFlight(
  saveEl: HTMLElement | null,
  targetEl: HTMLElement | null,
  theme: Theme,
  effects: EffectsLevel,
  outcome: Outcome = 'solo'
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
  const startX = from.left + from.width / 2
  const startY = from.top + from.height / 2

  const layer = document.createElement('div')
  layer.className = 'flight-overlay'
  layer.setAttribute('aria-hidden', 'true')
  document.body.appendChild(layer)

  let cancelled = false
  const timers: number[] = []
  const anims: Animation[] = []

  const cleanupAll = () => {
    cancelled = true
    for (const id of timers) window.clearTimeout(id)
    for (const a of anims) {
      try {
        a.cancel()
      } catch {
        // ignore
      }
    }
    window.removeEventListener('keydown', onEscape)
    layer.remove()
  }

  const onEscape = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      cleanupAll()
    }
  }
  window.addEventListener('keydown', onEscape)

  const launchOrbToReview = () => {
    if (cancelled) return
    const to = targetEl.getBoundingClientRect()
    const endX = to.left + to.width / 2
    const endY = to.top + to.height / 2
    const dx = endX - startX
    const dy = endY - startY
    const arcLift = Math.max(44, Math.min(95, Math.abs(dx) * 0.14 + 38))
    const midX = dx * 0.45
    const midY = dy * 0.45 - arcLift

    if (theme === 'light') {
      for (let i = 0; i < 2; i++) {
        const ripple = document.createElement('span')
        ripple.className = `flight-ripple flight-ripple-${i + 1}`
        ripple.style.left = `${startX}px`
        ripple.style.top = `${startY}px`
        layer.appendChild(ripple)
        anims.push(
          ripple.animate(
            [
              { transform: 'translate(-50%, -50%) scale(0.4)', opacity: 0.9 },
              { transform: 'translate(-50%, -50%) scale(2.6)', opacity: 0 },
            ],
            {
              duration: 380,
              delay: i * 70,
              easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
              fill: 'forwards',
            }
          )
        )
      }
    } else {
      const trail = document.createElement('span')
      trail.className = 'flight-trail'
      trail.style.left = `${startX}px`
      trail.style.top = `${startY}px`
      layer.appendChild(trail)
      anims.push(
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
            duration: 460,
            delay: 35,
            easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
            fill: 'forwards',
          }
        )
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

    const anim = orb.animate(
      [
        { transform: 'translate(-50%, -50%) scale(0.65) rotate(0deg)', opacity: 0.95 },
        {
          transform: `translate(calc(-50% + ${midX}px), calc(-50% + ${midY}px)) scale(1.15) rotate(${theme === 'light' ? '140deg' : '-90deg'})`,
          opacity: 1,
          offset: 0.45,
        },
        {
          transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.45) rotate(${theme === 'light' ? '280deg' : '-180deg'})`,
          opacity: 0.15,
        },
      ],
      {
        duration: 460,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
        fill: 'forwards',
      }
    )
    anims.push(anim)

    anim.onfinish = () => {
      cleanupAll()
      dispatchLanding()
    }
    timers.push(window.setTimeout(cleanupAll, 650))
  }

  // Catch / Seen / Fled stage (< 1.05s before flight -> < 1.55s total)
  const stage = document.createElement('div')
  stage.className = 'catch-stage'
  stage.style.left = `${startX}px`
  stage.style.top = `${startY - 38}px`
  layer.appendChild(stage)

  if (outcome === 'saw_solution') {
    const badge = document.createElement('span')
    badge.className = 'catch-callout catch-seen'
    badge.textContent = 'Seen'
    stage.appendChild(badge)
    anims.push(
      badge.animate(
        [
          { transform: 'translate(-50%, 6px) scale(0.85)', opacity: 0 },
          { transform: 'translate(-50%, -4px) scale(1)', opacity: 1, offset: 0.3 },
          { transform: 'translate(-50%, -14px) scale(0.95)', opacity: 0 },
        ],
        { duration: 540, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'forwards' }
      )
    )
    timers.push(window.setTimeout(launchOrbToReview, 460))
    return
  }

  if (outcome === 'gave_up') {
    const ball = document.createElement('img')
    ball.src = getItemSprite('poke-ball')
    ball.width = 26
    ball.height = 26
    ball.className = 'pixel-sprite catch-ball-img'
    stage.appendChild(ball)

    const label = document.createElement('span')
    label.className = 'catch-callout catch-fled'
    label.textContent = 'It fled...'
    stage.appendChild(label)

    playBlip('fled')
    anims.push(
      ball.animate(
        [
          { transform: 'translate(-50%, 0) rotate(0deg)', opacity: 1 },
          { transform: 'translate(0px, -18px) rotate(120deg)', opacity: 1, offset: 0.45 },
          { transform: 'translate(48px, 12px) rotate(280deg)', opacity: 0 },
        ],
        { duration: 520, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'forwards' }
      )
    )
    anims.push(
      label.animate(
        [
          { transform: 'translate(-50%, 10px)', opacity: 0 },
          { transform: 'translate(-50%, -6px)', opacity: 1, offset: 0.3 },
          { transform: 'translate(-50%, -14px)', opacity: 0 },
        ],
        { duration: 560, fill: 'forwards' }
      )
    )
    timers.push(window.setTimeout(launchOrbToReview, 520))
    return
  }

  // Solo / Hint: Poké Ball drops in, shakes 3x (120ms each, 210ms gaps), pops with "Caught!"
  const ball = document.createElement('img')
  ball.src = getItemSprite(outcome === 'hint' ? 'master-ball' : 'poke-ball')
  ball.width = 28
  ball.height = 28
  ball.className = 'pixel-sprite catch-ball-img'
  stage.appendChild(ball)

  anims.push(
    ball.animate(
      [
        { transform: 'translate(-50%, -26px) scale(0.8)', opacity: 0 },
        { transform: 'translate(-50%, 0) scale(1)', opacity: 1 },
      ],
      { duration: 110, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'forwards' }
    )
  )

  const shakeStarts = [130, 440, 750]
  for (const delay of shakeStarts) {
    anims.push(
      ball.animate(
        [
          { transform: 'translate(-50%, 0) rotate(0deg)' },
          { transform: 'translate(-50%, 0) rotate(-15deg)', offset: 0.3 },
          { transform: 'translate(-50%, 0) rotate(15deg)', offset: 0.7 },
          { transform: 'translate(-50%, 0) rotate(0deg)' },
        ],
        { duration: 120, delay, easing: 'ease-in-out' }
      )
    )
  }

  timers.push(
    window.setTimeout(() => {
      if (cancelled) return
      playBlip('catch')
      ball.style.opacity = '0'
      const caught = document.createElement('span')
      caught.className = 'catch-callout catch-success'
      caught.textContent = outcome === 'hint' ? 'Caught (assisted)!' : 'Caught!'
      stage.appendChild(caught)
      anims.push(
        caught.animate(
          [
            { transform: 'translate(-50%, 4px) scale(0.75)', opacity: 0 },
            { transform: 'translate(-50%, -6px) scale(1.06)', opacity: 1, offset: 0.35 },
            { transform: 'translate(-50%, -14px) scale(1)', opacity: 0 },
          ],
          { duration: 480, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'forwards' }
        )
      )
      launchOrbToReview()
    }, 930)
  )
}
