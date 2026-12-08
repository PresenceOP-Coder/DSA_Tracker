package db

import (
	"context"
	"errors"
	"testing"

	"dsa-tracker/internal/model"
)

func newTestStore(t *testing.T) (*Store, func()) {
	t.Helper()
	conn, err := Open(":memory:")
	if err != nil {
		t.Fatalf("open memory db: %v", err)
	}
	return NewStore(conn), func() { _ = conn.Close() }
}

func TestCreateAndFilterAttempts(t *testing.T) {
	store, cleanup := newTestStore(t)
	defer cleanup()
	ctx := context.Background()

	dur1 := 900
	conf1 := 4
	u1 := "user-alpha"
	a1, err := store.CreateAttempt(ctx, u1, model.CreateAttemptInput{
		Platform:      "LeetCode",
		Title:         "3. Longest Substring Without Repeating Characters",
		URL:           "https://leetcode.com/problems/longest-substring-without-repeating-characters/",
		Difficulty:    "Medium",
		DurationSec:   &dur1,
		Outcome:       "hint",
		FirstInstinct: "Nested loops over all substrings",
		StuckReason:   "Didn't know when to shrink the left pointer",
		Click:         "Advance left directly to lastSeen[ch] + 1 instead of shrinking one by one",
		MistakeType:   "Wrong pattern or approach",
		Confidence:    &conf1,
		FailedCode:    "for i := 0; i < n; i++ {}",
		FinalCode:     "for r := 0; r < n; r++ { l = max(l, seen[s[r]]+1) }",
		Patterns:      []string{"Sliding Window", "Hash Map"},
		StuckEvents: []model.StuckEventInput{
			{AtSec: 320, Note: "Left pointer falls behind on duplicate"},
		},
	})
	if err != nil {
		t.Fatalf("create a1: %v", err)
	}
	if a1.ID == 0 || a1.ProblemID == 0 {
		t.Fatalf("expected non-zero IDs, got attempt=%d problem=%d", a1.ID, a1.ProblemID)
	}
	if len(a1.StuckEvents) != 1 || a1.StuckEvents[0].AtSec != 320 {
		t.Fatalf("unexpected stuck events: %+v", a1.StuckEvents)
	}
	if len(a1.Patterns) != 2 {
		t.Fatalf("expected 2 patterns, got %+v", a1.Patterns)
	}

	// Verify initial review card was created.
	var reviewCount int
	if err := store.db.QueryRow(`SELECT COUNT(*) FROM reviews WHERE attempt_id = ?`, a1.ID).Scan(&reviewCount); err != nil {
		t.Fatalf("query reviews: %v", err)
	}
	if reviewCount != 1 {
		t.Fatalf("expected 1 review card created, got %d", reviewCount)
	}

	// Second attempt on same URL reuses problem row; URL-less problems do not collide.
	a2, err := store.CreateAttempt(ctx, u1, model.CreateAttemptInput{
		Title:       "Coin Change",
		Difficulty:  "Medium",
		Outcome:     "solo",
		Click:       "Initialize dp[0]=0 and dp[1..amount]=amount+1",
		MistakeType: "Missed edge case",
		Patterns:    []string{"sliding window", "DP"},
	})
	if err != nil {
		t.Fatalf("create a2: %v", err)
	}
	if a2.ProblemID == a1.ProblemID {
		t.Fatalf("expected separate problem ID for different problem")
	}

	// Filter by pattern case-insensitively.
	byPattern, err := store.ListAttempts(ctx, u1, model.AttemptFilter{Pattern: "sliding window"})
	if err != nil {
		t.Fatalf("list by pattern: %v", err)
	}
	if len(byPattern) != 2 {
		t.Fatalf("expected 2 attempts with sliding window, got %d", len(byPattern))
	}

	// Filter by query + mistake type.
	filtered, err := store.ListAttempts(ctx, u1, model.AttemptFilter{
		Query:       "lastSeen",
		MistakeType: "Wrong pattern or approach",
		Outcome:     "hint",
		Difficulty:  "Medium",
	})
	if err != nil {
		t.Fatalf("list filtered: %v", err)
	}
	if len(filtered) != 1 || filtered[0].ID != a1.ID {
		t.Fatalf("expected only a1, got %+v", filtered)
	}

	// Update click and patterns.
	newClick := "Move left pointer past previous index of repeated char"
	updated, err := store.UpdateAttempt(ctx, u1, a1.ID, model.UpdateAttemptInput{
		Click:    &newClick,
		Patterns: []string{"Sliding Window"},
	})
	if err != nil {
		t.Fatalf("update a1: %v", err)
	}
	if updated.Click != newClick || len(updated.Patterns) != 1 {
		t.Fatalf("unexpected updated attempt: %+v", updated)
	}
}

func TestValidationErrors(t *testing.T) {
	store, cleanup := newTestStore(t)
	defer cleanup()
	ctx := context.Background()

	_, err := store.CreateAttempt(ctx, "user-alpha", model.CreateAttemptInput{
		Title:   "Two Sum",
		Outcome: "solo",
		Click:   "",
	})
	if !errors.Is(err, ErrValidation) {
		t.Fatalf("expected ErrValidation for empty click, got %v", err)
	}

	_, err = store.CreateAttempt(ctx, "user-alpha", model.CreateAttemptInput{
		Title:       "Two Sum",
		Outcome:     "solo",
		Click:       "Use a hash map for complements",
		MistakeType: "Not in taxonomy",
	})
	if !errors.Is(err, ErrValidation) {
		t.Fatalf("expected ErrValidation for invalid mistake_type, got %v", err)
	}
}

func TestMultiUserIsolationAndRebind(t *testing.T) {
	store, cleanup := newTestStore(t)
	defer cleanup()
	ctx := context.Background()

	// Verify Postgres placeholder rebind helper.
	pgStore := NewStoreWithDialect(store.db, DialectPostgres)
	if got := pgStore.q("SELECT * FROM attempts WHERE user_id = ? AND id = ?"); got != "SELECT * FROM attempts WHERE user_id = $1 AND id = $2" {
		t.Fatalf("unexpected postgres rebind: %s", got)
	}

	// Both users can log the exact same URL independently.
	a1, err := store.CreateAttempt(ctx, "user-a", model.CreateAttemptInput{
		URL:      "https://leetcode.com/problems/two-sum/",
		Title:    "Two Sum",
		Outcome:  "solo",
		Click:    "Hash map stores value -> index",
		Patterns: []string{"Hash Map"},
	})
	if err != nil {
		t.Fatalf("user-a create: %v", err)
	}
	a2, err := store.CreateAttempt(ctx, "user-b", model.CreateAttemptInput{
		URL:      "https://leetcode.com/problems/two-sum/",
		Title:    "Two Sum",
		Outcome:  "hint",
		Click:    "Check complement before inserting current index",
		Patterns: []string{"Array"},
	})
	if err != nil {
		t.Fatalf("user-b create: %v", err)
	}

	if _, err := store.GetAttempt(ctx, "user-b", a1.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("expected ErrNotFound when user-b reads user-a attempt, got %v", err)
	}
	if err := store.DeleteAttempt(ctx, "user-a", a2.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("expected ErrNotFound when user-a deletes user-b attempt, got %v", err)
	}
	listA, err := store.ListAttempts(ctx, "user-a", model.AttemptFilter{})
	if err != nil || len(listA) != 1 || listA[0].ID != a1.ID {
		t.Fatalf("unexpected user-a list: %+v err=%v", listA, err)
	}
}
