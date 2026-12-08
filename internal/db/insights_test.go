package db

import (
	"context"
	"testing"
	"time"

	"dsa-tracker/internal/model"
)

func TestGetInsightsEmptyAndPopulated(t *testing.T) {
	store, cleanup := newTestStore(t)
	defer cleanup()
	ctx := context.Background()
	u := "user-ins"

	// Empty DB should return clean zero values without SQL NULL scan errors.
	empty, err := store.GetInsights(ctx, u)
	if err != nil {
		t.Fatalf("empty GetInsights: %v", err)
	}
	if empty.Summary.TotalAttempts != 0 || empty.Summary.AvgDurationSec != nil {
		t.Fatalf("unexpected empty summary: %+v", empty.Summary)
	}

	d1, d2, d3 := 600, 900, 1200
	cHigh := 5
	jan := time.Date(2026, 1, 10, 10, 0, 0, 0, time.UTC)
	feb := time.Date(2026, 2, 14, 10, 0, 0, 0, time.UTC)

	// Attempt 1: same problem, hint + Sliding Window + Missed edge case
	a1, err := store.CreateAttempt(ctx, u, model.CreateAttemptInput{
		URL:         "https://leetcode.com/problems/min-window/",
		Title:       "Minimum Window Substring",
		Difficulty:  "Hard",
		StartedAt:   &jan,
		DurationSec: &d1,
		Outcome:     "hint",
		Click:       "Track formed count instead of scanning map",
		MistakeType: "Missed edge case",
		Patterns:    []string{"Sliding Window"},
		StuckEvents: []model.StuckEventInput{{AtSec: 200, Note: "Duplicate chars in target"}},
	})
	if err != nil {
		t.Fatalf("a1: %v", err)
	}

	// Attempt 2: repeat struggle on same problem + high confidence miscalibration + same mistake cluster
	_, err = store.CreateAttempt(ctx, u, model.CreateAttemptInput{
		URL:         "https://leetcode.com/problems/min-window/",
		Title:       "Minimum Window Substring",
		Difficulty:  "Hard",
		StartedAt:   &feb,
		DurationSec: &d2,
		Outcome:     "saw_solution",
		Click:       "Shrink left while formed == required",
		MistakeType: "Missed edge case",
		Confidence:  &cHigh,
		Patterns:    []string{"Sliding Window"},
		StuckEvents: []model.StuckEventInput{{AtSec: 400, Note: "Window shrink condition off"}},
	})
	if err != nil {
		t.Fatalf("a2: %v", err)
	}

	// Attempt 3: solo solve on Binary Search
	_, err = store.CreateAttempt(ctx, u, model.CreateAttemptInput{
		Title:       "Search in Rotated Sorted Array",
		Difficulty:  "Medium",
		StartedAt:   &feb,
		DurationSec: &d3,
		Outcome:     "solo",
		Click:       "Check which half is sorted before comparing target",
		Patterns:    []string{"Binary Search"},
	})
	if err != nil {
		t.Fatalf("a3: %v", err)
	}

	// Mark review for a1 as failed ('again') to test review failure rate.
	if _, err := store.AnswerReview(ctx, u, a1.ID, "again", feb); err != nil {
		t.Fatalf("answer review: %v", err)
	}

	rep, err := store.GetInsights(ctx, u)
	if err != nil {
		t.Fatalf("populated GetInsights: %v", err)
	}

	if rep.Summary.TotalAttempts != 3 || rep.Summary.TotalProblems != 2 {
		t.Fatalf("unexpected summary counts: %+v", rep.Summary)
	}
	if rep.Summary.AvgFirstStuckSec == nil || *rep.Summary.AvgFirstStuckSec != 300 {
		t.Fatalf("expected avg first stuck 300, got %+v", rep.Summary.AvgFirstStuckSec)
	}
	if len(rep.Mistakes) != 1 || rep.Mistakes[0].Count != 2 {
		t.Fatalf("unexpected mistakes: %+v", rep.Mistakes)
	}
	if len(rep.MistakesByMonth) != 2 {
		t.Fatalf("expected 2 monthly mistake rows, got %+v", rep.MistakesByMonth)
	}
	if len(rep.Patterns) != 2 || rep.Patterns[0].Pattern != "Sliding Window" || rep.Patterns[0].ReviewFailCount != 1 {
		t.Fatalf("unexpected patterns (weakest first): %+v", rep.Patterns)
	}
	if len(rep.RepeatStruggleProblems) != 1 || rep.RepeatStruggleProblems[0].NonSoloAttempts != 2 {
		t.Fatalf("unexpected repeat struggle problems: %+v", rep.RepeatStruggleProblems)
	}
	if len(rep.Miscalibrated) != 1 || rep.Miscalibrated[0].Confidence != 5 {
		t.Fatalf("unexpected miscalibrated: %+v", rep.Miscalibrated)
	}
	if len(rep.SameMistakeAgain) != 1 || rep.SameMistakeAgain[0].Count != 2 || len(rep.SameMistakeAgain[0].Examples) != 2 {
		t.Fatalf("unexpected same mistake cluster: %+v", rep.SameMistakeAgain)
	}
}
