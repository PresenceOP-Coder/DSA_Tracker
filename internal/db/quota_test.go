package db

import (
	"context"
	"errors"
	"testing"
	"time"
)

func TestConsumeAIQuota(t *testing.T) {
	store, cleanup := newTestStore(t)
	defer cleanup()
	ctx := context.Background()
	now := time.Date(2026, 12, 8, 12, 0, 0, 0, time.UTC)

	// Allow 2 analyze calls for user-a.
	if err := store.ConsumeAIQuota(ctx, "user-a", "analyze", 2, now); err != nil {
		t.Fatalf("call 1: %v", err)
	}
	if err := store.ConsumeAIQuota(ctx, "user-a", "analyze", 2, now); err != nil {
		t.Fatalf("call 2: %v", err)
	}
	// 3rd call exceeds limit.
	if err := store.ConsumeAIQuota(ctx, "user-a", "analyze", 2, now); !errors.Is(err, ErrQuotaExceeded) {
		t.Fatalf("expected ErrQuotaExceeded on call 3, got %v", err)
	}

	// Separate user and separate kind still have independent quota.
	if err := store.ConsumeAIQuota(ctx, "user-b", "analyze", 2, now); err != nil {
		t.Fatalf("user-b call 1: %v", err)
	}
	if err := store.ConsumeAIQuota(ctx, "user-a", "hint", 2, now); err != nil {
		t.Fatalf("user-a hint call 1: %v", err)
	}

	// Next UTC day resets quota.
	tomorrow := now.Add(24 * time.Hour)
	if err := store.ConsumeAIQuota(ctx, "user-a", "analyze", 2, tomorrow); err != nil {
		t.Fatalf("tomorrow call 1: %v", err)
	}
}
