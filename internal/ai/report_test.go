package ai

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"dsa-tracker/internal/model"
)

func TestParseReportJSON(t *testing.T) {
	raw := `{
		"summary": "You frequently miss boundary conditions on Sliding Window.",
		"top_recurring_mistakes": [
			{"mistake_type": "Missed edge case", "explanation": "Empty or duplicate bounds", "example_attempts": [{"id": 1, "title": "Min Window"}]}
		],
		"weak_patterns": [{"pattern": "Sliding Window", "diagnosis": "Shrink condition off by one"}],
		"practice_recommendations": [{"focus_area": "Sliding Window", "action": "Trace 2-element windows by hand", "goal": "3 solo solves"}]
	}`
	rep, err := ParseReportJSON(raw)
	if err != nil {
		t.Fatalf("ParseReportJSON: %v", err)
	}
	if len(rep.TopRecurringMistakes) != 1 || len(rep.PracticeRecommendations) != 1 {
		t.Fatalf("unexpected report: %+v", rep)
	}
}

func TestGenerateHintHTTP(t *testing.T) {
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{
			"model": "claude-test",
			"content": []map[string]string{
				{"type": "text", "text": "Think about maintaining a monotonic invariant over indices."},
			},
		})
	}))
	defer ts.Close()

	client := &ClaudeClient{
		apiKey:     "test-key",
		model:      "claude-test",
		endpoint:   ts.URL,
		httpClient: ts.Client(),
	}

	resp, err := client.GenerateHint(context.Background(), model.HintRequest{
		Title: "Largest Rectangle in Histogram",
		Level: 1,
	})
	if err != nil {
		t.Fatalf("GenerateHint: %v", err)
	}
	if resp.Level != 1 || resp.Label != "Pattern category" || resp.Hint == "" {
		t.Fatalf("unexpected hint response: %+v", resp)
	}
}
