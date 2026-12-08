package db

import (
	"context"
	"testing"
	"time"

	"dsa-tracker/internal/model"
)

func TestReviewsDueAndAnswer(t *testing.T) {
	store, cleanup := newTestStore(t)
	defer cleanup()
	ctx := context.Background()
	u := "user-rev"

	attempt, err := store.CreateAttempt(ctx, u, model.CreateAttemptInput{
		Title:         "Merge Intervals",
		Difficulty:    "Medium",
		Outcome:       "hint",
		FirstInstinct: "Compare every pair of intervals",
		Click:         "Sort by start time first so overlapping intervals are adjacent",
		MistakeType:   "Wrong pattern or approach",
		Patterns:      []string{"Intervals", "Sorting"},
	})
	if err != nil {
		t.Fatalf("create attempt: %v", err)
	}

	now := time.Now().UTC()
	// Initially due in 24h, so due now = 0, total = 1.
	resNow, err := store.ListDueReviews(ctx, u, now, false)
	if err != nil {
		t.Fatalf("list due now: %v", err)
	}
	if resNow.DueCount != 0 || resNow.TotalCards != 1 || resNow.NextDueAt == nil {
		t.Fatalf("unexpected resNow: %+v", resNow)
	}

	// 25 hours later, card is due.
	later := now.Add(25 * time.Hour)
	resDue, err := store.ListDueReviews(ctx, u, later, false)
	if err != nil {
		t.Fatalf("list due later: %v", err)
	}
	if resDue.DueCount != 1 || len(resDue.Cards) != 1 {
		t.Fatalf("expected 1 due card, got %+v", resDue)
	}
	card := resDue.Cards[0]
	if card.Attempt.ID != attempt.ID || card.Attempt.Problem.Title != "Merge Intervals" {
		t.Fatalf("unexpected card attempt: %+v", card.Attempt)
	}

	// Answer "again" -> resolve_blind becomes true, due in 1 day.
	answered, err := store.AnswerReview(ctx, u, card.ID, "again", later)
	if err != nil {
		t.Fatalf("answer again: %v", err)
	}
	if !answered.ResolveBlind || answered.Repetitions != 0 || answered.Ease != 2.3 {
		t.Fatalf("unexpected answered again: %+v", answered)
	}

	// No longer due right after answering.
	afterAnswer, err := store.ListDueReviews(ctx, u, later, false)
	if err != nil {
		t.Fatalf("list after answer: %v", err)
	}
	if afterAnswer.DueCount != 0 {
		t.Fatalf("expected 0 due after answering, got %d", afterAnswer.DueCount)
	}
}
