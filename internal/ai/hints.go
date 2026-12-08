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

type Hinter interface {
	Enabled() bool
	ModelName() string
	GenerateHint(ctx context.Context, req model.HintRequest) (*model.HintResponse, error)
}

func HintLevelLabel(level int) (string, error) {
	switch level {
	case 1:
		return "Pattern category", nil
	case 2:
		return "Data structure / state", nil
	case 3:
		return "Key observation", nil
	default:
		return "", fmt.Errorf("invalid hint level %d: must be 1, 2, or 3", level)
	}
}

func buildHintPrompts(req model.HintRequest) (string, string, string, error) {
	label, err := HintLevelLabel(req.Level)
	if err != nil {
		return "", "", "", err
	}
	if strings.TrimSpace(req.Title) == "" && strings.TrimSpace(req.URL) == "" {
		return "", "", "", errors.New("problem title or URL is required for a hint")
	}

	system := `You provide progressive DSA hints without EVER giving away the solution or writing code.
Rules:
- Level 1 (Pattern category): Name only the general problem-solving family or reframing (1-2 sentences).
- Level 2 (Data structure / state): Suggest the data structure or DP/pointer state representation without the transition/algorithm steps (1-2 sentences).
- Level 3 (Key observation): Point to the single invariant or bottleneck observation, still WITHOUT giving step-by-step pseudocode or full solution (2 sentences max).
Never output code blocks.`

	var user strings.Builder
	fmt.Fprintf(&user, "Problem: %s\n", req.Title)
	if req.URL != "" {
		fmt.Fprintf(&user, "URL: %s\n", req.URL)
	}
	if req.Difficulty != "" {
		fmt.Fprintf(&user, "Difficulty: %s\n", req.Difficulty)
	}
	if req.FirstInstinct != "" {
		fmt.Fprintf(&user, "User's first instinct: %s\n", req.FirstInstinct)
	}
	if req.StuckReason != "" {
		fmt.Fprintf(&user, "Where user is stuck: %s\n", req.StuckReason)
	}
	if len(req.PreviousHints) > 0 {
		user.WriteString("Previous hints given:\n")
		for i, h := range req.PreviousHints {
			fmt.Fprintf(&user, "- Level %d: %s\n", i+1, h)
		}
	}
	fmt.Fprintf(&user, "Provide ONLY Hint Level %d (%s).", req.Level, label)
	return label, system, user.String(), nil
}

func (c *ClaudeClient) GenerateHint(ctx context.Context, req model.HintRequest) (*model.HintResponse, error) {
	if !c.Enabled() {
		return nil, ErrNotConfigured
	}
	label, system, userPrompt, err := buildHintPrompts(req)
	if err != nil {
		return nil, err
	}

	payload := map[string]any{
		"model":      c.model,
		"max_tokens": 220,
		"system":     system,
		"messages": []map[string]string{
			{"role": "user", "content": userPrompt},
		},
	}

	rawReq, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, c.endpoint, bytes.NewReader(rawReq))
	if err != nil {
		return nil, err
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("x-api-key", c.apiKey)
	httpReq.Header.Set("anthropic-version", "2023-06-01")

	resp, err := c.httpClient.Do(httpReq)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	respBytes, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("claude API status %d: %s", resp.StatusCode, strings.TrimSpace(string(respBytes)))
	}

	var apiResp struct {
		Model   string `json:"model"`
		Content []struct {
			Type string `json:"type"`
			Text string `json:"text"`
		} `json:"content"`
	}
	if err := json.Unmarshal(respBytes, &apiResp); err != nil {
		return nil, err
	}

	var parts []string
	for _, b := range apiResp.Content {
		if b.Type == "text" && strings.TrimSpace(b.Text) != "" {
			parts = append(parts, strings.TrimSpace(b.Text))
		}
	}
	if len(parts) == 0 {
		return nil, errors.New("claude returned empty hint")
	}

	usedModel := apiResp.Model
	if usedModel == "" {
		usedModel = c.model
	}
	return &model.HintResponse{
		Level: req.Level,
		Label: label,
		Hint:  strings.Join(parts, "\n"),
		Model: usedModel,
	}, nil
}
