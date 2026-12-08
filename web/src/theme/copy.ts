import type { Outcome } from '../types'

export type Theme = 'light' | 'dark'

export interface NavLabels {
  log: string
  review: string
  insights: string
  history: string
}

export const NAV_LABELS_BASE: NavLabels = {
  log: 'Log attempt',
  review: 'Review',
  insights: 'Insights',
  history: 'History',
}

export const NAV_LABELS_FLAVOR: NavLabels = {
  log: 'Encounter',
  review: 'Training',
  insights: 'Trainer card',
  history: 'Pokédex',
}

export const OUTCOME_COPY: Record<
  Outcome,
  { flavor: string; original: string; short: string }
> = {
  solo: {
    flavor: 'Caught',
    original: 'Solved alone',
    short: 'Caught',
  },
  hint: {
    flavor: 'Caught (assisted)',
    original: 'Solved with hint',
    short: 'Assisted',
  },
  saw_solution: {
    flavor: 'Seen',
    original: 'Saw solution',
    short: 'Seen',
  },
  gave_up: {
    flavor: 'Fled',
    original: 'Gave up',
    short: 'Fled',
  },
}

export function getThemedCopy(theme: Theme) {
  if (theme === 'dark') {
    return {
      personaName: 'Gengar Terminal',
      appSubtitle: 'Haunted Terminal',
      reviewEmptyTitle: 'Nothing is haunting you today.',
      reviewEmptyZero:
        'Log an encounter first — its insight card will materialize in 24 hours.',
      reviewEmptyQueueClear: 'All shadows quiet for now.',
      historyEmpty:
        'Your Pokédex is empty. Record an encounter after your next problem.',
      historyFilteredEmpty: 'No encounters match those filters.',
      insightsEmpty:
        'Log a few encounters first to uncover patterns, mistake frequencies, and miscalibration.',
      sameMistakeTitle: 'Still haunting you',
      sameMistakeEmpty:
        'No recurring (pattern + mistake) hauntings yet. Keep logging to expose blind spots.',
      similarTitle: 'Familiar phantom',
      logSubtitle:
        'Capture your first instinct, where it broke, and the single insight that clicked.',
      reviewSubtitle:
        'Recall the key insight before lifting the shadow.',
      insightsSubtitle:
        'Recurring patterns, mistake rates, and AI coaching computed directly from your logs.',
      historySubtitle:
        'Search past encounters, filter by type or pattern, and inspect code diffs.',
    }
  }

  return {
    personaName: 'Alakazam Study',
    appSubtitle: 'Psychic Library',
    reviewEmptyTitle: 'No cards due. Your mind is clear.',
    reviewEmptyZero:
      'Log an attempt first — its insight card will arrive in 24 hours.',
    reviewEmptyQueueClear: 'Every insight due today is crystal clear.',
    historyEmpty:
      'No entries recorded yet. Log an encounter after your next problem.',
    historyFilteredEmpty: 'No recorded attempts match the current filters.',
    insightsEmpty:
      'Log a few attempts first to see mistake frequencies, weak patterns, and calibration stats.',
    sameMistakeTitle: 'Same mistake again',
    sameMistakeEmpty:
      'No repeated (pattern + mistake type) combinations yet. Keep logging to surface blind spots.',
    similarTitle: "You've seen something like this before",
    logSubtitle:
      'Capture how you thought, where it broke, and the single insight that clicked.',
    reviewSubtitle:
      'Recall the insight from your first instinct before revealing the click.',
    insightsSubtitle:
      'Recurring mistake patterns, solve rates, and AI coaching built on your SQL metrics.',
    historySubtitle:
      'Search past insights, filter by mistake type or pattern, and inspect code diffs.',
  }
}
