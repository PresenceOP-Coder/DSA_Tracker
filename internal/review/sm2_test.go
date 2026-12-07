package review

import (
	"testing"
	"time"
)

func TestScheduleSM2(t *testing.T) {
	now := time.Date(2026, 12, 7, 10, 0, 0, 0, time.UTC)

	// Good progression: 1 day -> 3 days -> 3 * 2.5 = 7.5 days.
	r1, err := Schedule(CardState{IntervalDays: 0, Ease: 2.5, Repetitions: 0}, RatingGood, now)
	if err != nil {
		t.Fatalf("r1 error: %v", err)
	}
	if r1.IntervalDays != 1 || r1.Repetitions != 1 || r1.Ease != 2.5 {
		t.Fatalf("unexpected r1: %+v", r1)
	}

	r2, err := Schedule(r1.CardState, RatingGood, now)
	if err != nil {
		t.Fatalf("r2 error: %v", err)
	}
	if r2.IntervalDays != 3 || r2.Repetitions != 2 {
		t.Fatalf("unexpected r2: %+v", r2)
	}

	r3, err := Schedule(r2.CardState, RatingGood, now)
	if err != nil {
		t.Fatalf("r3 error: %v", err)
	}
	if r3.IntervalDays != 7.5 || r3.Repetitions != 3 {
		t.Fatalf("unexpected r3: %+v", r3)
	}

	// Again resets repetitions to 0, interval to 1, lowers ease by 0.2 (min 1.3).
	again, err := Schedule(r3.CardState, RatingAgain, now)
	if err != nil {
		t.Fatalf("again error: %v", err)
	}
	if again.Repetitions != 0 || again.IntervalDays != 1 || again.Ease != 2.3 {
		t.Fatalf("unexpected again: %+v", again)
	}

	// Ease floor at 1.3.
	floor, err := Schedule(CardState{IntervalDays: 5, Ease: 1.35, Repetitions: 2}, RatingAgain, now)
	if err != nil {
		t.Fatalf("floor error: %v", err)
	}
	if floor.Ease != 1.3 {
		t.Fatalf("expected ease floor 1.3, got %v", floor.Ease)
	}

	// Hard multiplies interval by 1.2 and reduces ease by 0.15.
	hard, err := Schedule(CardState{IntervalDays: 5, Ease: 2.5, Repetitions: 2}, RatingHard, now)
	if err != nil {
		t.Fatalf("hard error: %v", err)
	}
	if hard.IntervalDays != 6 || hard.Ease != 2.35 {
		t.Fatalf("unexpected hard: %+v", hard)
	}

	// Easy adds 1.3x multiplier and +0.15 ease.
	easy, err := Schedule(CardState{IntervalDays: 0, Ease: 2.5, Repetitions: 0}, RatingEasy, now)
	if err != nil {
		t.Fatalf("easy error: %v", err)
	}
	if easy.IntervalDays != 1.3 || easy.Repetitions != 1 || easy.Ease != 2.65 {
		t.Fatalf("unexpected easy: %+v", easy)
	}
}
