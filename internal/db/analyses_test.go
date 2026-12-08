package db

import (
	"context"
	"testing"

	"dsa-tracker/internal/model"
)

func TestAnalysesAndVerdictOverrides(t *testing.T) {
	store, cleanup := newTestStore(t)
	defer cleanup()
	ctx := context.Background()
	u := "user-an"

	attempt, err := store.CreateAttempt(ctx, u, model.CreateAttemptInput{
		Title:       "Binary Search",
		Outcome:     "hint",
		Click:       "Use mid = l + (r-l)/2 and r = mid when searching lower bound",
		MistakeType: "Implementation bug",
	})
	if err != nil {
		t.Fatalf("create attempt: %v", err)
	}

	failing := "[1, 2], target=2"
	saved, err := store.SaveAttemptAnalysis(ctx, u, attempt.ID, model.AttemptAnalysisResult{
		SuggestedMistakeType: "Missed edge case",
		RootCause:            "Off-by-one loop condition missed single element.",
		BugClass:             "off_by_one",
		ClickQuality:         model.ClickQuality{Specific: true, Feedback: "Good boundary note."},
		FailingInput:         &failing,
		Confidence:           0.82,
		PromptVersion:        "attempt-critic-v1",
	}, "claude-sonnet-4-20250514")
	if err != nil {
		t.Fatalf("save analysis: %v", err)
	}
	if saved.ID == 0 || saved.Result.BugClass != "off_by_one" {
		t.Fatalf("unexpected saved analysis: %+v", saved)
	}

	// Override verdict and apply to attempt.
	updated, err := store.SetAnalysisVerdict(ctx, u, saved.ID, VerdictInput{
		Status:         "overridden",
		MistakeType:    "Wrong pattern or approach",
		BugClass:       "logic_error",
		Note:           "Actually misunderstood lower bound monotonicity",
		ApplyToAttempt: true,
	})
	if err != nil {
		t.Fatalf("SetAnalysisVerdict: %v", err)
	}
	if updated.UserVerdict == nil || updated.UserVerdict.Status != "overridden" {
		t.Fatalf("expected overridden user_verdict, got %+v", updated.UserVerdict)
	}

	// Attempt should reflect updated mistake_type and include analysis in GetAttempt.
	gotAttempt, err := store.GetAttempt(ctx, u, attempt.ID)
	if err != nil {
		t.Fatalf("GetAttempt: %v", err)
	}
	if gotAttempt.MistakeType != "Wrong pattern or approach" {
		t.Fatalf("expected attempt mistake_type updated, got %q", gotAttempt.MistakeType)
	}
	if len(gotAttempt.Analyses) != 1 || gotAttempt.Analyses[0].UserVerdict == nil {
		t.Fatalf("expected 1 hydrated analysis with verdict, got %+v", gotAttempt.Analyses)
	}

	// Few-shot overrides list should include this correction.
	overrides, err := store.ListRecentOverrides(ctx, u, 3)
	if err != nil {
		t.Fatalf("ListRecentOverrides: %v", err)
	}
	if len(overrides) != 1 || overrides[0].CorrectedMistakeType != "Wrong pattern or approach" {
		t.Fatalf("unexpected overrides: %+v", overrides)
	}
}
