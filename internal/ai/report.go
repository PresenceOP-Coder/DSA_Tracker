package ai

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"

	"dsa-tracker/internal/model"
)

const ReportPromptVersion = "aggregate-report-v1"

type ReportRequest struct {
	Insights       model.InsightsReport
	RecentAttempts []model.Attempt
}

type ReportGenerator interface {
	Enabled() bool
	ModelName() string
	GenerateReport(ctx context.Context, req ReportRequest) (*model.AggregateReportResult, string, error)
}

func buildReportSystemPrompt() string {
	return `You are a DSA study coach analyzing an engineer's SQL-computed performance metrics and recent attempt summaries.
Do NOT invent or recount statistics—use the exact numbers provided.
Respond with ONLY valid JSON (no markdown fences) matching this exact schema:
{
  "summary": "<2-3 sentence diagnosis of current habits and trajectory>",
  "top_recurring_mistakes": [
    {
      "mistake_type": "<from data>",
      "explanation": "<why it keeps happening based on attempts>",
      "example_attempts": [{ "id": 1, "title": "Problem Title" }]
    }
  ],
  "weak_patterns": [
    { "pattern": "<pattern name>", "diagnosis": "<specific weakness & what breaks>" }
  ],
  "practice_recommendations": [
    {
      "focus_area": "<pattern or mistake type>",
      "action": "<concrete drill or constraint to practice>",
      "goal": "<measurable target>"
    }
  ]
}
Keep practice_recommendations to 2-3 concrete, actionable items.`
}

func buildReportUserPrompt(req ReportRequest) string {
	var b strings.Builder
	s := req.Insights.Summary
	fmt.Fprintf(&b, "SQL Summary: total_attempts=%d, total_problems=%d, solo=%d (%.0f%%), hint=%d, saw_solution=%d, gave_up=%d\n",
		s.TotalAttempts, s.TotalProblems, s.SoloCount, s.SoloRate*100, s.HintCount, s.SawSolutionCount, s.GaveUpCount)

	if len(req.Insights.Mistakes) > 0 {
		b.WriteString("\nMistake frequencies:\n")
		for _, m := range req.Insights.Mistakes {
			fmt.Fprintf(&b, "- %s: %d (%.0f%%)\n", m.MistakeType, m.Count, m.Percentage)
		}
	}

	if len(req.Insights.Patterns) > 0 {
		b.WriteString("\nPattern stats (weakest first):\n")
		for _, p := range req.Insights.Patterns {
			fmt.Fprintf(&b, "- %s: total=%d, solo_rate=%.0f%%, hint=%d, saw_solution=%d, gave_up=%d, review_fail_rate=%.0f%%\n",
				p.Pattern, p.Total, p.SoloRate*100, p.HintCount, p.SawSolutionCount, p.GaveUpCount, p.ReviewFailRate*100)
		}
	}

	if len(req.RecentAttempts) > 0 {
		b.WriteString("\nRecent attempt summaries (no raw code):\n")
		for _, a := range req.RecentAttempts {
			fmt.Fprintf(&b, "- [id=%d] %s | outcome=%s | mistake=%q | patterns=%s | instinct=%q | stuck=%q | click=%q\n",
				a.ID, a.Problem.Title, a.Outcome, a.MistakeType, strings.Join(a.Patterns, ","),
				truncate(a.FirstInstinct, 140), truncate(a.StuckReason, 140), truncate(a.Click, 180))
		}
	}
	return b.String()
}

func (c *ClaudeClient) GenerateReport(ctx context.Context, req ReportRequest) (*model.AggregateReportResult, string, error) {
	if !c.Enabled() {
		return nil, c.model, ErrNotConfigured
	}

	payload := map[string]any{
		"model":      c.model,
		"max_tokens": 1100,
		"system":     buildReportSystemPrompt(),
		"messages": []map[string]string{
			{"role": "user", "content": buildReportUserPrompt(req)},
		},
	}

	rawReq, err := json.Marshal(payload)
	if err != nil {
		return nil, c.model, err
	}

	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, c.endpoint, bytes.NewReader(rawReq))
	if err != nil {
		return nil, c.model, err
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("x-api-key", c.apiKey)
	httpReq.Header.Set("anthropic-version", "2023-06-01")

	resp, err := c.httpClient.Do(httpReq)
	if err != nil {
		return nil, c.model, err
	}
	defer resp.Body.Close()

	respBytes, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, c.model, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, c.model, fmt.Errorf("claude API status %d: %s", resp.StatusCode, strings.TrimSpace(string(respBytes)))
	}

	var apiResp struct {
		Model   string `json:"model"`
		Content []struct {
			Type string `json:"type"`
			Text string `json:"text"`
		} `json:"content"`
	}
	if err := json.Unmarshal(respBytes, &apiResp); err != nil {
		return nil, c.model, err
	}

	var textParts []string
	for _, b := range apiResp.Content {
		if b.Type == "text" && strings.TrimSpace(b.Text) != "" {
			textParts = append(textParts, b.Text)
		}
	}
	if len(textParts) == 0 {
		return nil, c.model, errors.New("claude returned empty report content")
	}

	res, err := ParseReportJSON(strings.Join(textParts, "\n"))
	if err != nil {
		return nil, c.model, err
	}
	usedModel := apiResp.Model
	if usedModel == "" {
		usedModel = c.model
	}
	return res, usedModel, nil
}

func ParseReportJSON(raw string) (*model.AggregateReportResult, error) {
	cleaned := strings.TrimSpace(raw)
	cleaned = strings.TrimPrefix(cleaned, "```json")
	cleaned = strings.TrimPrefix(cleaned, "```")
	cleaned = strings.TrimSuffix(cleaned, "```")
	cleaned = strings.TrimSpace(cleaned)

	var res model.AggregateReportResult
	if err := json.Unmarshal([]byte(cleaned), &res); err != nil {
		return nil, fmt.Errorf("parse report JSON: %w", err)
	}
	if res.TopRecurringMistakes == nil {
		res.TopRecurringMistakes = []model.ReportRecurringMistake{}
	}
	if res.WeakPatterns == nil {
		res.WeakPatterns = []model.ReportWeakPattern{}
	}
	if res.PracticeRecommendations == nil {
		res.PracticeRecommendations = []model.ReportPracticeSuggestion{}
	}
	res.PromptVersion = ReportPromptVersion
	return &res, nil
}
