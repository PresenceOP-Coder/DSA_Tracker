package review

import (
	"fmt"
	"math"
	"strings"
	"time"
)

type Rating string

const (
	RatingAgain Rating = "again"
	RatingHard  Rating = "hard"
	RatingGood  Rating = "good"
	RatingEasy  Rating = "easy"
)

const MinEase = 1.3

type CardState struct {
	IntervalDays float64
	Ease         float64
	Repetitions  int
}

type ScheduleResult struct {
	CardState
	DueAt time.Time
}

func ParseRating(raw string) (Rating, error) {
	r := Rating(strings.ToLower(strings.TrimSpace(raw)))
	switch r {
	case RatingAgain, RatingHard, RatingGood, RatingEasy:
		return r, nil
	default:
		return "", fmt.Errorf("invalid rating %q: must be again, hard, good, or easy", raw)
	}
}

// Schedule applies the simplified SM-2 rules from the spec.
func Schedule(cur CardState, rating Rating, now time.Time) (ScheduleResult, error) {
	ease := cur.Ease
	if ease < MinEase {
		ease = 2.5
	}
	reps := cur.Repetitions
	interval := cur.IntervalDays

	switch rating {
	case RatingAgain:
		reps = 0
		interval = 1
		ease = math.Max(MinEase, ease-0.2)
	case RatingHard:
		base := interval
		if base < 1 {
			base = 1
		}
		interval = base * 1.2
		ease = math.Max(MinEase, ease-0.15)
	case RatingGood:
		switch {
		case reps == 0:
			interval = 1
		case reps == 1:
			interval = 3
		default:
			base := interval
			if base < 1 {
				base = 1
			}
			interval = base * ease
		}
		reps++
	case RatingEasy:
		switch {
		case reps == 0:
			interval = 1 * 1.3
		case reps == 1:
			interval = 3 * 1.3
		default:
			base := interval
			if base < 1 {
				base = 1
			}
			interval = base * ease * 1.3
		}
		reps++
		ease += 0.15
	default:
		return ScheduleResult{}, fmt.Errorf("unsupported rating %q", rating)
	}

	// Round to 2 decimals for clean display and storage.
	interval = math.Round(interval*100) / 100
	ease = math.Round(ease*100) / 100
	dueAt := now.UTC().Add(time.Duration(interval * 24 * float64(time.Hour)))

	return ScheduleResult{
		CardState: CardState{
			IntervalDays: interval,
			Ease:         ease,
			Repetitions:  reps,
		},
		DueAt: dueAt,
	}, nil
}
