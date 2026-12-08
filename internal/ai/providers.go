package ai

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"dsa-tracker/internal/model"
)

const (
	DefaultOpenAIModel = "gpt-4o-mini"
	DefaultGeminiModel = "gemini-2.5-flash"

	OpenAIEndpoint       = "https://api.openai.com/v1/chat/completions"
	GeminiEndpointPrefix = "https://generativelanguage.googleapis.com/v1beta/models/"
)

// ProviderClient implements Analyzer across Anthropic, OpenAI, and Google Gemini via net/http.
type ProviderClient struct {
	provider   string
	apiKey     string
	model      string
	endpoint   string
	httpClient *http.Client
}

func DefaultModelForProvider(provider string) string {
	switch strings.ToLower(strings.TrimSpace(provider)) {
	case "openai":
		return DefaultOpenAIModel
	case "gemini":
		return DefaultGeminiModel
	default:
		return DefaultClaudeModel
	}
}

func NewProviderClient(provider, apiKey, modelName string) (*ProviderClient, error) {
	p := strings.ToLower(strings.TrimSpace(provider))
	key := strings.TrimSpace(apiKey)
	if key == "" {
		return nil, ErrNotConfigured
	}
	m := strings.TrimSpace(modelName)
	if m == "" {
		m = DefaultModelForProvider(p)
	}

	var endpoint string
	switch p {
	case "anthropic":
		endpoint = DefaultEndpoint
	case "openai":
		endpoint = OpenAIEndpoint
	case "gemini":
		endpoint = GeminiEndpointPrefix + url.PathEscape(m) + ":generateContent"
	default:
		return nil, fmt.Errorf("unsupported AI provider %q", provider)
	}

	return &ProviderClient{
		provider: p,
		apiKey:   key,
		model:    m,
		endpoint: endpoint,
		httpClient: &http.Client{
			Timeout: 35 * time.Second,
		},
	}, nil
}

func (c *ProviderClient) Enabled() bool {
	return c != nil && c.apiKey != ""
}

func (c *ProviderClient) ModelName() string {
	return c.model
}

func (c *ProviderClient) AnalyzeAttempt(ctx context.Context, req AnalyzeRequest) (*model.AttemptAnalysisResult, string, error) {
	text, usedModel, err := c.complete(ctx, buildSystemPrompt(), buildUserPrompt(req), 700, true)
	if err != nil {
		return nil, usedModel, err
	}
	res, err := ParseAnalysisJSON(text)
	if err != nil {
		return nil, usedModel, err
	}
	return res, usedModel, nil
}

func (c *ProviderClient) GenerateReport(ctx context.Context, req ReportRequest) (*model.AggregateReportResult, string, error) {
	text, usedModel, err := c.complete(ctx, buildReportSystemPrompt(), buildReportUserPrompt(req), 1100, true)
	if err != nil {
		return nil, usedModel, err
	}
	res, err := ParseReportJSON(text)
	if err != nil {
		return nil, usedModel, err
	}
	return res, usedModel, nil
}

func (c *ProviderClient) GenerateHint(ctx context.Context, req model.HintRequest) (*model.HintResponse, error) {
	label, system, userPrompt, err := buildHintPrompts(req)
	if err != nil {
		return nil, err
	}
	text, usedModel, err := c.complete(ctx, system, userPrompt, 220, false)
	if err != nil {
		return nil, err
	}
	return &model.HintResponse{
		Level: req.Level,
		Label: label,
		Hint:  strings.TrimSpace(text),
		Model: usedModel,
	}, nil
}

func (c *ProviderClient) complete(ctx context.Context, systemPrompt, userPrompt string, maxTokens int, jsonMode bool) (string, string, error) {
	if !c.Enabled() {
		return "", c.model, ErrNotConfigured
	}

	switch c.provider {
	case "anthropic":
		return c.completeAnthropic(ctx, systemPrompt, userPrompt, maxTokens)
	case "openai":
		return c.completeOpenAI(ctx, systemPrompt, userPrompt, maxTokens, jsonMode)
	case "gemini":
		return c.completeGemini(ctx, systemPrompt, userPrompt, maxTokens, jsonMode)
	default:
		return "", c.model, fmt.Errorf("unsupported provider %q", c.provider)
	}
}

func (c *ProviderClient) postJSON(ctx context.Context, targetURL string, headers map[string]string, payload any) ([]byte, error) {
	raw, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, targetURL, bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("%s API status %d: %s", c.provider, resp.StatusCode, strings.TrimSpace(string(body)))
	}
	return body, nil
}

func (c *ProviderClient) completeAnthropic(ctx context.Context, systemPrompt, userPrompt string, maxTokens int) (string, string, error) {
	body, err := c.postJSON(ctx, c.endpoint, map[string]string{
		"x-api-key":         c.apiKey,
		"anthropic-version": "2023-06-01",
	}, map[string]any{
		"model":      c.model,
		"max_tokens": maxTokens,
		"system":     systemPrompt,
		"messages": []map[string]string{
			{"role": "user", "content": userPrompt},
		},
	})
	if err != nil {
		return "", c.model, err
	}
	var resp struct {
		Model   string `json:"model"`
		Content []struct {
			Type string `json:"type"`
			Text string `json:"text"`
		} `json:"content"`
	}
	if err := json.Unmarshal(body, &resp); err != nil {
		return "", c.model, err
	}
	var out []string
	for _, b := range resp.Content {
		if b.Type == "text" && strings.TrimSpace(b.Text) != "" {
			out = append(out, b.Text)
		}
	}
	if len(out) == 0 {
		return "", c.model, errors.New("anthropic returned empty response")
	}
	usedModel := resp.Model
	if usedModel == "" {
		usedModel = c.model
	}
	return strings.Join(out, "\n"), usedModel, nil
}

func (c *ProviderClient) completeOpenAI(ctx context.Context, systemPrompt, userPrompt string, maxTokens int, jsonMode bool) (string, string, error) {
	payload := map[string]any{
		"model":      c.model,
		"max_tokens": maxTokens,
		"messages": []map[string]string{
			{"role": "system", "content": systemPrompt},
			{"role": "user", "content": userPrompt},
		},
	}
	if jsonMode {
		payload["response_format"] = map[string]string{"type": "json_object"}
	}
	body, err := c.postJSON(ctx, c.endpoint, map[string]string{
		"Authorization": "Bearer " + c.apiKey,
	}, payload)
	if err != nil {
		return "", c.model, err
	}
	var resp struct {
		Model   string `json:"model"`
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
	}
	if err := json.Unmarshal(body, &resp); err != nil {
		return "", c.model, err
	}
	if len(resp.Choices) == 0 || strings.TrimSpace(resp.Choices[0].Message.Content) == "" {
		return "", c.model, errors.New("openai returned empty response")
	}
	usedModel := resp.Model
	if usedModel == "" {
		usedModel = c.model
	}
	return resp.Choices[0].Message.Content, usedModel, nil
}

func (c *ProviderClient) completeGemini(ctx context.Context, systemPrompt, userPrompt string, maxTokens int, jsonMode bool) (string, string, error) {
	genCfg := map[string]any{
		"maxOutputTokens": maxTokens,
	}
	if jsonMode {
		genCfg["responseMimeType"] = "application/json"
	}
	body, err := c.postJSON(ctx, c.endpoint, map[string]string{
		"x-goog-api-key": c.apiKey,
	}, map[string]any{
		"systemInstruction": map[string]any{
			"parts": []map[string]string{{"text": systemPrompt}},
		},
		"contents": []map[string]any{
			{
				"role":  "user",
				"parts": []map[string]string{{"text": userPrompt}},
			},
		},
		"generationConfig": genCfg,
	})
	if err != nil {
		return "", c.model, err
	}
	var resp struct {
		Candidates []struct {
			Content struct {
				Parts []struct {
					Text string `json:"text"`
				} `json:"parts"`
			} `json:"content"`
		} `json:"candidates"`
	}
	if err := json.Unmarshal(body, &resp); err != nil {
		return "", c.model, err
	}
	if len(resp.Candidates) == 0 {
		return "", c.model, errors.New("gemini returned empty candidates")
	}
	var out []string
	for _, p := range resp.Candidates[0].Content.Parts {
		if strings.TrimSpace(p.Text) != "" {
			out = append(out, p.Text)
		}
	}
	if len(out) == 0 {
		return "", c.model, errors.New("gemini returned empty response")
	}
	return strings.Join(out, "\n"), c.model, nil
}
