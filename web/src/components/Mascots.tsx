import type { Theme } from '../theme/copy'

export function BrandMascotLogo({ theme }: { theme: Theme }) {
  if (theme === 'dark') {
    // Gengar-inspired mark: round shadow silhouette, angled eyes, fanged grin
    return (
      <svg
        viewBox="0 0 32 32"
        width="24"
        height="24"
        className="mascot-logo"
        aria-hidden="true"
      >
        <path
          d="M16 4c-5.5 0-10 4.2-10 10.2 0 5.4 4.1 10.6 10 10.6s10-5.2 10-10.6C26 8.2 21.5 4 16 4Z"
          fill="var(--primary)"
        />
        <path d="M7.5 8.5 5 3.5l5.5 2.5ZM24.5 8.5 27 3.5l-5.5 2.5Z" fill="var(--primary)" />
        <path d="M9.5 13.5 14 15l-3.8 1.6Z" fill="var(--eye-red)" />
        <path d="M22.5 13.5 18 15l3.8 1.6Z" fill="var(--eye-red)" />
        <path
          d="M10.5 19c1.8 1.6 9.2 1.6 11 0"
          fill="none"
          stroke="var(--fang-white)"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <path d="M13 19.3v1.4M16 19.6v1.5M19 19.3v1.4" stroke="var(--bg)" strokeWidth="1" />
      </svg>
    )
  }

  // Alakazam-inspired mark: crossed spoons + psychic aura arc
  return (
    <svg
      viewBox="0 0 32 32"
      width="24"
      height="24"
      className="mascot-logo"
      aria-hidden="true"
    >
      <circle
        cx="16"
        cy="16"
        r="13"
        fill="var(--aura-soft)"
        stroke="var(--primary)"
        strokeWidth="1.2"
        strokeDasharray="4 3"
      />
      <g stroke="var(--armor-brown)" strokeWidth="2" strokeLinecap="round">
        <line x1="8.5" y1="23.5" x2="22" y2="10" />
        <line x1="23.5" y1="23.5" x2="10" y2="10" />
      </g>
      <ellipse
        cx="22.5"
        cy="9.5"
        rx="3.2"
        ry="2.2"
        transform="rotate(-45 22.5 9.5)"
        fill="var(--spoon-silver)"
      />
      <ellipse
        cx="9.5"
        cy="9.5"
        rx="3.2"
        ry="2.2"
        transform="rotate(45 9.5 9.5)"
        fill="var(--spoon-silver)"
      />
    </svg>
  )
}

export function EmptyStateMascot({ theme }: { theme: Theme }) {
  if (theme === 'dark') {
    return (
      <svg
        viewBox="0 0 96 96"
        width="76"
        height="76"
        className="empty-mascot empty-mascot-gengar"
        aria-hidden="true"
      >
        <ellipse cx="48" cy="84" rx="24" ry="5" fill="var(--aura-soft)" />
        <g className="gengar-sway">
          <path
            d="M24 30 17 14l17 8c4-1.5 9-2 14-2s10 .5 14 2l17-8-7 16c5 6 7 14 7 22 0 15-13 26-31 26S17 67 17 52c0-8 2-16 7-22Z"
            fill="var(--raised)"
            stroke="var(--border-strong)"
            strokeWidth="2"
          />
          <path d="M28 45 42 50 30 55Z" fill="var(--eye-red)" />
          <path d="M68 45 54 50 66 55Z" fill="var(--eye-red)" />
          <path
            className="gengar-grin-pulse"
            d="M31 61c6 6.5 28 6.5 34 0-4 3.5-29 3.5-34 0Z"
            fill="var(--fang-white)"
            stroke="var(--fang-white)"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M39 62v4M48 63v4M57 62v4" stroke="var(--bg)" strokeWidth="1.4" />
        </g>
      </svg>
    )
  }

  return (
    <svg
      viewBox="0 0 96 96"
      width="76"
      height="76"
      className="empty-mascot empty-mascot-alakazam"
      aria-hidden="true"
    >
      <circle cx="48" cy="48" r="32" fill="var(--aura-soft)" />
      <circle
        cx="48"
        cy="48"
        r="22"
        fill="none"
        stroke="var(--primary)"
        strokeWidth="1.4"
        strokeDasharray="5 4"
      />
      <polygon
        points="48,34 60,54 36,54"
        fill="none"
        stroke="var(--chest-red)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="48" cy="47" r="3.5" fill="var(--primary)" />
      <g className="alakazam-spoons-orbit">
        <g transform="translate(48 16)">
          <line x1="0" y1="0" x2="0" y2="10" stroke="var(--armor-brown)" strokeWidth="2" strokeLinecap="round" />
          <ellipse cx="0" cy="-2" rx="3.2" ry="4.5" fill="var(--spoon-silver)" />
        </g>
        <g transform="translate(48 80) rotate(180)">
          <line x1="0" y1="0" x2="0" y2="10" stroke="var(--armor-brown)" strokeWidth="2" strokeLinecap="round" />
          <ellipse cx="0" cy="-2" rx="3.2" ry="4.5" fill="var(--spoon-silver)" />
        </g>
      </g>
    </svg>
  )
}

export function ThemeSpinner({ theme, label = 'Loading...' }: { theme: Theme; label?: string }) {
  return (
    <div className="theme-spinner-wrap" role="status" aria-live="polite">
      {theme === 'dark' ? (
        <svg viewBox="0 0 40 40" width="32" height="32" className="theme-spinner" aria-hidden="true">
          <circle cx="20" cy="20" r="14" fill="none" stroke="var(--border)" strokeWidth="2" />
          <circle cx="20" cy="6" r="4" fill="var(--glow)" />
          <circle cx="20" cy="34" r="2.5" fill="var(--primary)" opacity="0.7" />
        </svg>
      ) : (
        <svg viewBox="0 0 40 40" width="32" height="32" className="theme-spinner" aria-hidden="true">
          <circle cx="20" cy="20" r="14" fill="none" stroke="var(--border)" strokeWidth="1.5" />
          <ellipse cx="20" cy="6" rx="4" ry="2.6" fill="var(--primary)" />
          <ellipse cx="20" cy="34" rx="4" ry="2.6" fill="var(--spoon-silver)" />
        </svg>
      )}
      <span className="muted-sm">{label}</span>
    </div>
  )
}
