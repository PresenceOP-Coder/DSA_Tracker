package ai

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"dsa-tracker/internal/model"
)

func TestOpenAIAndGeminiProviderClients(t *testing.T) {
	openaiSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer sk-openai-test" {
			t.Fatalf("missing bearer auth: %q", r.Header.Get("Authorization"))
		}
		_ = json.NewEncoder(w).Encode(map[string]any{
			"model": "gpt-4o-mini",
			"choices": []map[string]any{
				{"message": map[string]string{"content": "Try a monotonic stack tracking indices."}},
			},
		})
	}))
	defer openaiSrv.Close()

	oai, err := NewProviderClient("openai", "sk-openai-test", "gpt-4o-mini")
	if err != nil {
		t.Fatalf("NewProviderClient openai: %v", err)
	}
	oai.endpoint = openaiSrv.URL
	oai.httpClient = openaiSrv.Client()

	hint, err := oai.GenerateHint(context.Background(), model.HintRequest{Title: "Daily Temperatures", Level: 1})
	if err != nil || hint.Hint == "" {
		t.Fatalf("openai hint failed: %+v err=%v", hint, err)
	}

	geminiSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("x-goog-api-key") != "AIza-test-key" {
			t.Fatalf("missing x-goog-api-key header")
		}
		_ = json.NewEncoder(w).Encode(map[string]any{
			"candidates": []map[string]any{
				{
					"content": map[string]any{
						"parts": []map[string]string{
							{"text": `{"suggested_mistake_type":"Missed edge case","root_cause":"Empty slice","bug_class":"missed_edge_case","click_quality":{"specific":true,"feedback":"Clear."},"failing_input":"[]","confidence":0.9}`},
						},
					},
				},
			},
		})
	}))
	defer geminiSrv.Close()

	gem, err := NewProviderClient("gemini", "AIza-test-key", "gemini-2.5-flash")
	if err != nil {
		t.Fatalf("NewProviderClient gemini: %v", err)
	}
	gem.endpoint = geminiSrv.URL
	gem.httpClient = geminiSrv.Client()

	res, usedModel, err := gem.AnalyzeAttempt(context.Background(), AnalyzeRequest{
		Attempt: model.Attempt{Problem: model.Problem{Title: "Subsets"}, Outcome: "solo", Click: "Include base empty slice"},
	})
	if err != nil || usedModel != "gemini-2.5-flash" || res.BugClass != "missed_edge_case" {
		t.Fatalf("gemini analyze failed: res=%+v model=%s err=%v", res, usedModel, err)
	}
}
