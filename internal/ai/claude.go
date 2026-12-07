package ai

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"

	"dsa-tracker/internal/model"
)

const (
	PromptVersion      = "attempt-critic-v1"
	DefaultClaudeModel = "claude-sonnet-4-20250514"
	DefaultEndpoint    = "https://api.anthropic.com/v1/messages"
)

var ErrNotConfigured = errors.New("ANTHROPIC_API_KEY is not configured")

type FewShotExample struct {
	ProblemTitle         string `json:"problem_title"`
	Click                string `json:"click"`
	AISuggestedMistake   string `json:"ai_suggested_mistake"`
	CorrectedMistakeType string `json:"corrected_mistake_type"`
	CorrectedBugClass    string `json:"corrected_bug_class,omitempty"`
}

type AnalyzeRequest struct {
	Attempt  model.Attempt
	Examples []FewShotExample
}

type Analyzer interface {
	Enabled() bool
	ModelName() string
	AnalyzeAttempt(ctx context.Context, req AnalyzeRequest) (*model.AttemptAnalysisResult, string, error)
	GenerateReport(ctx context.Context, req ReportRequest) (*model.AggregateReportResult, string, error)
	GenerateHint(ctx context.Context, req model.HintRequest) (*model.HintResponse, error)
}

type ClaudeClient struct {
	apiKey     string
	model      string
	endpoint   string
	httpClient *http.Client
}

func NewClaudeClientFromEnv() *ClaudeClient {
	modelName := strings.TrimSpace(os.Getenv("ANTHROPIC_MODEL"))
	if modelName == "" {
		modelName = DefaultClaudeModel
	}
	return &ClaudeClient{
		apiKey:   strings.TrimSpace(os.Getenv("ANTHROPIC_API_KEY")),
		model:    modelName,
		endpoint: DefaultEndpoint,
		httpClient: &http.Client{
			Timeout: 30 * time.Second,
		},
	}
}

func (c *ClaudeClient) Enabled() bool {
	return c != nil && c.apiKey != ""
}

func (c *ClaudeClient) ModelName() string {
	return c.model
}

func buildSystemPrompt() string {
	return fmt.Sprintf(`You are an analytical DSA mistake critic helping a single engineer sharpen how they think and debug.
Respond with ONLY valid JSON (no markdown fences, no prose) matching this exact schema:
{
  "suggested_mistake_type": "<one of the fixed taxonomy values>",
  "root_cause": "<one concise sentence>",
  "bug_class": "<off_by_one | wrong_init | mutation_during_iteration | missed_edge_case | wrong_data_structure | logic_error | none>",
  "click_quality": { "specific": true, "feedback": "<what is vague or missing, or brief confirmation if crisp>" },
  "failing_input": "<a small concrete input where the failed code breaks, or null>",
  "confidence": 0.0
}

Fixed mistake taxonomy (must choose exactly one):
- %s

Rules:
1. Evaluate click_quality strictly: a good click names the concrete invariant, boundary, or transition—not generic advice like "use DP" or "handle edge cases".
2. Only provide failing_input when failed_code is present and clearly fails on a small concrete example; otherwise null.
3. confidence is a float between 0.0 and 1.0.`,
		strings.Join(model.MistakeTaxonomy, "\n- "),
	)
}

func buildUserPrompt(req AnalyzeRequest) string {
	a := req.Attempt
	diff := ComputeLineDiff(a.FailedCode, a.FinalCode)

	var b strings.Builder
	fmt.Fprintf(&b, "Problem: %s\n", a.Problem.Title)
	if a.Problem.URL != "" {
		fmt.Fprintf(&b, "URL: %s\n", a.Problem.URL)
	}
	if a.Problem.Difficulty != "" {
		fmt.Fprintf(&b, "Difficulty: %s\n", a.Problem.Difficulty)
	}
	fmt.Fprintf(&b, "Outcome: %s\n", a.Outcome)
	if len(a.Patterns) > 0 {
		fmt.Fprintf(&b, "Patterns: %s\n", strings.Join(a.Patterns, ", "))
	}
	if a.MistakeType != "" {
		fmt.Fprintf(&b, "User-selected mistake type: %s\n", a.MistakeType)
	}
	if a.FirstInstinct != "" {
		fmt.Fprintf(&b, "First instinct: %s\n", a.FirstInstinct)
	}
	if a.StuckReason != "" {
		fmt.Fprintf(&b, "Where it broke: %s\n", a.StuckReason)
	}
	fmt.Fprintf(&b, "User's click: %s\n", a.Click)

	if a.FailedCode != "" {
		fmt.Fprintf(&b, "\nFailed code:\n```\n%s\n```\n", truncate(a.FailedCode, 3500))
	}
	if a.FinalCode != "" {
		fmt.Fprintf(&b, "\nFinal code:\n```\n%s\n```\n", truncate(a.FinalCode, 3500))
	}
	if diff != "" {
		fmt.Fprintf(&b, "\nCode diff:\n```diff\n%s\n```\n", truncate(diff, 3500))
	}

	if len(req.Examples) > 0 {
		b.WriteString("\nRecent user overrides to calibrate your labels:\n")
		for _, ex := range req.Examples {
			fmt.Fprintf(&b, "- Problem %q | Click %q | AI suggested %q -> User corrected to %q (bug_class: %q)\n",
				ex.ProblemTitle, ex.Click, ex.AISuggestedMistake, ex.CorrectedMistakeType, ex.CorrectedBugClass)
		}
	}

	return b.String()
}

func truncate(s string, max int) string {
	if len(s) <= max {
		return s
	}
	return s[:max] + "\n... (truncated)"
}

func (c *ClaudeClient) AnalyzeAttempt(ctx context.Context, req AnalyzeRequest) (*model.AttemptAnalysisResult, string, error) {
	if !c.Enabled() {
		return nil, c.model, ErrNotConfigured
	}

	payload := map[string]any{
		"model":      c.model,
		"max_tokens": 700,
		"system":     buildSystemPrompt(),
		"messages": []map[string]string{
			{"role": "user", "content": buildUserPrompt(req)},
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
		return nil, c.model, fmt.Errorf("decode claude response: %w", err)
	}

	var textParts []string
	for _, block := range apiResp.Content {
		if block.Type == "text" && strings.TrimSpace(block.Text) != "" {
			textParts = append(textParts, block.Text)
		}
	}
	if len(textParts) == 0 {
		return nil, c.model, errors.New("claude returned empty content")
	}

	parsed, err := ParseAnalysisJSON(strings.Join(textParts, "\n"))
	if err != nil {
		return nil, c.model, err
	}
	usedModel := apiResp.Model
	if usedModel == "" {
		usedModel = c.model
	}
	return parsed, usedModel, nil
}

// ParseAnalysisJSON parses and normalizes raw LLM JSON output onto the fixed spec taxonomy.
func ParseAnalysisJSON(raw string) (*model.AttemptAnalysisResult, error) {
	cleaned := strings.TrimSpace(raw)
	cleaned = strings.TrimPrefix(cleaned, "```json")
	cleaned = strings.TrimPrefix(cleaned, "```")
	cleaned = strings.TrimSuffix(cleaned, "```")
	cleaned = strings.TrimSpace(cleaned)

	var res model.AttemptAnalysisResult
	if err := json.Unmarshal([]byte(cleaned), &res); err != nil {
		return nil, fmt.Errorf("parse analysis JSON: %w", err)
	}

	res.SuggestedMistakeType = normalizeMistakeType(res.SuggestedMistakeType)
	res.BugClass = normalizeBugClass(res.BugClass)
	if res.Confidence < 0 {
		res.Confidence = 0
	} else if res.Confidence > 1 {
		res.Confidence = 1
	}
	res.PromptVersion = PromptVersion
	return &res, nil
}

func normalizeMistakeType(raw string) string {
	trimmed := strings.TrimSpace(raw)
	for _, mt := range model.MistakeTaxonomy {
		if strings.EqualFold(mt, trimmed) {
			return mt
		}
	}
	return "Implementation bug"
}

func normalizeBugClass(raw string) string {
	trimmed := strings.ToLower(strings.TrimSpace(raw))
	for _, bc := range model.ValidBugClasses {
		if bc == trimmed {
			return bc
		}
	}
	return "none"
}
