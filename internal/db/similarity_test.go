package db

import (
	"context"
	"testing"

	"dsa-tracker/internal/model"
)

func TestSimilaritySearch(t *testing.T) {
	store, cleanup := newTestStore(t)
	defer cleanup()
	ctx := context.Background()
	u := "user-sim"

	a1, err := store.CreateAttempt(ctx, u, model.CreateAttemptInput{
		Title:         "3. Longest Substring Without Repeating Characters",
		Outcome:       "hint",
		FirstInstinct: "Nested loops over substrings",
		StuckReason:   "Left pointer jumped back when duplicate character appeared",
		Click:         "Advance left pointer to max(left, lastSeen[ch] + 1)",
		MistakeType:   "Implementation bug",
		Patterns:      []string{"Sliding Window", "Hash Map"},
	})
	if err != nil {
		t.Fatalf("a1: %v", err)
	}

	_, err = store.CreateAttempt(ctx, u, model.CreateAttemptInput{
		Title:       "Coin Change",
		Outcome:     "solo",
		Click:       "Bottom-up DP table initialized with amount + 1",
		MistakeType: "Wrong pattern or approach",
		Patterns:    []string{"DP"},
	})
	if err != nil {
		t.Fatalf("a2: %v", err)
	}

	// Similar search for a new sliding window attempt with overlapping click/stuck reasoning.
	matches, err := store.FindSimilar(ctx, u, model.SimilarSearchInput{
		Click:       "Move left pointer past lastSeen index on duplicate",
		StuckReason: "Left pointer falls behind on duplicate character",
		MistakeType: "Implementation bug",
		Patterns:    []string{"Sliding Window"},
	}, 5)
	if err != nil {
		t.Fatalf("FindSimilar: %v", err)
	}
	if len(matches) == 0 || matches[0].AttemptID != a1.ID {
		t.Fatalf("expected a1 as top match, got %+v", matches)
	}
}
