package ai

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"dsa-tracker/internal/model"
)

func TestComputeLineDiff(t *testing.T) {
	diff := ComputeLineDiff("a := 1\nb := 2", "a := 1\nb := 3")
	if !strings.Contains(diff, "- b := 2") || !strings.Contains(diff, "+ b := 3") {
		t.Fatalf("unexpected diff:\n%s", diff)
	}
}

func TestParseAnalysisJSONAndNormalization(t *testing.T) {
	raw := "```json\n" + `{
		"suggested_mistake_type": "wrong pattern or approach",
		"root_cause": "Used greedy instead of DP on overlapping subproblems.",
		"bug_class": "OFF_BY_ONE",
		"click_quality": { "specific": false, "feedback": "State which recurrence state changed." },
		"failing_input": "[1, 3, 4], target=6",
		"confidence": 1.4
	}` + "\n```"

	res, err := ParseAnalysisJSON(raw)
	if err != nil {
		t.Fatalf("ParseAnalysisJSON: %v", err)
	}
	if res.SuggestedMistakeType != "Wrong pattern or approach" {
		t.Fatalf("expected canonical taxonomy match, got %q", res.SuggestedMistakeType)
	}
	if res.BugClass != "off_by_one" {
		t.Fatalf("expected normalized bug_class off_by_one, got %q", res.BugClass)
	}
	if res.Confidence != 1.0 {
		t.Fatalf("expected clamped confidence 1.0, got %v", res.Confidence)
	}
	if res.ClickQuality.Specific {
		t.Fatalf("expected click_quality.specific false")
	}
}

func TestClaudeClientHTTP(t *testing.T) {
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("x-api-key") != "test-key" {
			t.Fatalf("missing x-api-key header")
		}
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Fatalf("decode request: %v", err)
		}
		_ = json.NewEncoder(w).Encode(map[string]any{
			"model": "claude-test",
			"content": []map[string]string{
				{
					"type": "text",
					"text": `{"suggested_mistake_type":"Missed edge case","root_cause":"Did not handle empty array.","bug_class":"missed_edge_case","click_quality":{"specific":true,"feedback":"Clear invariant."},"failing_input":"[]","confidence":0.87}`,
				},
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

	res, usedModel, err := client.AnalyzeAttempt(context.Background(), AnalyzeRequest{
		Attempt: model.Attempt{
			Problem: model.Problem{Title: "Two Sum"},
			Outcome: "hint",
			Click:   "Return empty slice when len(nums) < 2",
		},
	})
	if err != nil {
		t.Fatalf("AnalyzeAttempt: %v", err)
	}
	if usedModel != "claude-test" || res.SuggestedMistakeType != "Missed edge case" {
		t.Fatalf("unexpected result: model=%s res=%+v", usedModel, res)
	}
}
