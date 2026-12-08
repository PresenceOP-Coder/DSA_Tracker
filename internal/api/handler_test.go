package api

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"dsa-tracker/internal/ai"
	"dsa-tracker/internal/auth"
	"dsa-tracker/internal/db"
	"dsa-tracker/internal/model"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

type stubAnalyzer struct{}

func (stubAnalyzer) Enabled() bool     { return true }
func (stubAnalyzer) ModelName() string { return "stub-claude" }
func (stubAnalyzer) AnalyzeAttempt(ctx context.Context, req ai.AnalyzeRequest) (*model.AttemptAnalysisResult, string, error) {
	return &model.AttemptAnalysisResult{
		SuggestedMistakeType: "Implementation bug",
		RootCause:            "Off by one on loop termination.",
		BugClass:             "off_by_one",
		ClickQuality:         model.ClickQuality{Specific: true, Feedback: "Clear boundary condition."},
		Confidence:           0.91,
		PromptVersion:        ai.PromptVersion,
	}, "stub-claude", nil
}
func (stubAnalyzer) GenerateReport(ctx context.Context, req ai.ReportRequest) (*model.AggregateReportResult, string, error) {
	return &model.AggregateReportResult{
		Summary: "Good early momentum.",
		TopRecurringMistakes: []model.ReportRecurringMistake{
			{MistakeType: "Implementation bug", Explanation: "Loop boundary slips."},
		},
		WeakPatterns: []model.ReportWeakPattern{
			{Pattern: "Binary Search", Diagnosis: "Inclusive vs exclusive bounds."},
		},
		PracticeRecommendations: []model.ReportPracticeSuggestion{
			{FocusArea: "Binary Search", Action: "Write loop invariant comments", Goal: "3 solo solves"},
		},
		PromptVersion: ai.ReportPromptVersion,
	}, "stub-claude", nil
}
func (stubAnalyzer) GenerateHint(ctx context.Context, req model.HintRequest) (*model.HintResponse, error) {
	label, err := ai.HintLevelLabel(req.Level)
	if err != nil {
		return nil, err
	}
	return &model.HintResponse{
		Level: req.Level,
		Label: label,
		Hint:  "Consider halving the search space monotonically.",
		Model: "stub-claude",
	}, nil
}

func newTestServer(t *testing.T) (*Server, func()) {
	t.Helper()
	conn, err := db.Open(":memory:")
	if err != nil {
		t.Fatalf("open memory db: %v", err)
	}
	srv := NewServerWithAI(db.NewStore(conn), nil, stubAnalyzer{}, nil)
	return srv, func() { _ = conn.Close() }
}

func TestAttemptAPILifecycle(t *testing.T) {
	srv, cleanup := newTestServer(t)
	defer cleanup()

	// 1. Create attempt with URL auto-fill for title/platform.
	body := `{
		"url": "https://leetcode.com/problems/binary-search/",
		"difficulty": "Easy",
		"outcome": "solo",
		"click": "Use l <= r when searching inclusive bounds",
		"mistake_type": "Implementation bug",
		"patterns": ["Binary Search"]
	}`
	req := httptest.NewRequest(http.MethodPost, "/api/attempts", bytes.NewBufferString(body))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, req)

	if rec.Code != http.StatusCreated {
		t.Fatalf("POST /api/attempts status = %d, body = %s", rec.Code, rec.Body.String())
	}

	var created model.Attempt
	if err := json.NewDecoder(rec.Body).Decode(&created); err != nil {
		t.Fatalf("decode created attempt: %v", err)
	}
	if created.Problem.Platform != "LeetCode" || created.Problem.Title != "Binary Search" {
		t.Fatalf("unexpected auto-filled problem: %+v", created.Problem)
	}

	// 2. Add stuck event.
	stuckReq := httptest.NewRequest(http.MethodPost, "/api/attempts/1/stuck", bytes.NewBufferString(`{"at_sec":125,"note":"Infinite loop on l=mid"}`))
	stuckRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(stuckRec, stuckReq)
	if stuckRec.Code != http.StatusCreated {
		t.Fatalf("POST stuck status = %d, body = %s", stuckRec.Code, stuckRec.Body.String())
	}

	// 3. List attempts filtered by difficulty.
	listReq := httptest.NewRequest(http.MethodGet, "/api/attempts?difficulty=Easy", nil)
	listRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(listRec, listReq)
	if listRec.Code != http.StatusOK {
		t.Fatalf("GET /api/attempts status = %d", listRec.Code)
	}

	var listResp struct {
		Attempts []model.Attempt `json:"attempts"`
	}
	if err := json.NewDecoder(listRec.Body).Decode(&listResp); err != nil {
		t.Fatalf("decode list: %v", err)
	}
	if len(listResp.Attempts) != 1 || len(listResp.Attempts[0].StuckEvents) != 1 {
		t.Fatalf("unexpected list response: %+v", listResp)
	}

	// 4. Check review endpoints (practice-ahead via ?all=true and answer).
	dueReq := httptest.NewRequest(http.MethodGet, "/api/reviews/due?all=true", nil)
	dueRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(dueRec, dueReq)
	if dueRec.Code != http.StatusOK {
		t.Fatalf("GET /api/reviews/due status = %d, body = %s", dueRec.Code, dueRec.Body.String())
	}
	var dueResp model.DueReviewsResponse
	if err := json.NewDecoder(dueRec.Body).Decode(&dueResp); err != nil {
		t.Fatalf("decode due reviews: %v", err)
	}
	if dueResp.TotalCards != 1 || len(dueResp.Cards) != 1 {
		t.Fatalf("expected 1 review card, got %+v", dueResp)
	}

	ansReq := httptest.NewRequest(http.MethodPost, "/api/reviews/1/answer", bytes.NewBufferString(`{"rating":"good"}`))
	ansRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(ansRec, ansReq)
	if ansRec.Code != http.StatusOK {
		t.Fatalf("POST /api/reviews/1/answer status = %d, body = %s", ansRec.Code, ansRec.Body.String())
	}

	// 5. Insights endpoint.
	insReq := httptest.NewRequest(http.MethodGet, "/api/insights", nil)
	insRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(insRec, insReq)
	if insRec.Code != http.StatusOK {
		t.Fatalf("GET /api/insights status = %d, body = %s", insRec.Code, insRec.Body.String())
	}
	var insResp model.InsightsReport
	if err := json.NewDecoder(insRec.Body).Decode(&insResp); err != nil {
		t.Fatalf("decode insights: %v", err)
	}
	if insResp.Summary.TotalAttempts != 1 {
		t.Fatalf("expected 1 total attempt in insights, got %+v", insResp.Summary)
	}

	// 6. AI analyze and verdict endpoints.
	anReq := httptest.NewRequest(http.MethodPost, "/api/attempts/1/analyze", nil)
	anRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(anRec, anReq)
	if anRec.Code != http.StatusCreated {
		t.Fatalf("POST /api/attempts/1/analyze status = %d, body = %s", anRec.Code, anRec.Body.String())
	}
	var anResp model.AIAnalysis
	if err := json.NewDecoder(anRec.Body).Decode(&anResp); err != nil {
		t.Fatalf("decode analysis: %v", err)
	}
	if anResp.Result.BugClass != "off_by_one" || !anResp.Result.ClickQuality.Specific {
		t.Fatalf("unexpected analysis: %+v", anResp)
	}

	verReq := httptest.NewRequest(http.MethodPost, "/api/analyses/1/verdict", bytes.NewBufferString(`{"status":"confirmed"}`))
	verRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(verRec, verReq)
	if verRec.Code != http.StatusOK {
		t.Fatalf("POST /api/analyses/1/verdict status = %d, body = %s", verRec.Code, verRec.Body.String())
	}

	// 7. Phase 5: similarity, reports, and hint ladder endpoints.
	simReq := httptest.NewRequest(http.MethodPost, "/api/similar", bytes.NewBufferString(`{"click":"inclusive bounds l <= r","patterns":["Binary Search"]}`))
	simRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(simRec, simReq)
	if simRec.Code != http.StatusOK {
		t.Fatalf("POST /api/similar status = %d, body = %s", simRec.Code, simRec.Body.String())
	}

	repReq := httptest.NewRequest(http.MethodPost, "/api/reports", nil)
	repRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(repRec, repReq)
	if repRec.Code != http.StatusCreated {
		t.Fatalf("POST /api/reports status = %d, body = %s", repRec.Code, repRec.Body.String())
	}

	latestReq := httptest.NewRequest(http.MethodGet, "/api/reports/latest", nil)
	latestRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(latestRec, latestReq)
	if latestRec.Code != http.StatusOK {
		t.Fatalf("GET /api/reports/latest status = %d", latestRec.Code)
	}

	hintReq := httptest.NewRequest(http.MethodPost, "/api/hints", bytes.NewBufferString(`{"title":"Binary Search","level":1}`))
	hintRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(hintRec, hintReq)
	if hintRec.Code != http.StatusOK {
		t.Fatalf("POST /api/hints status = %d, body = %s", hintRec.Code, hintRec.Body.String())
	}

	// 8. Delete attempt.
	delReq := httptest.NewRequest(http.MethodDelete, "/api/attempts/1", nil)
	delRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(delRec, delReq)
	if delRec.Code != http.StatusNoContent {
		t.Fatalf("DELETE status = %d", delRec.Code)
	}
}

func signTestJWT(t *testing.T, secret, sub string) string {
	t.Helper()
	tok := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
		"sub": sub,
		"exp": time.Now().Add(time.Hour).Unix(),
	})
	s, err := tok.SignedString([]byte(secret))
	if err != nil {
		t.Fatalf("sign jwt: %v", err)
	}
	return s
}

func TestAuthenticatedMultiUserIsolation(t *testing.T) {
	secret := "test-supabase-secret"
	t.Setenv("SUPABASE_JWT_SECRET", secret)

	conn, err := db.Open(":memory:")
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	defer conn.Close()

	verifier := auth.NewSupabaseVerifierFromEnv()
	srv := NewServerFull(db.NewStore(conn), nil, stubAnalyzer{}, nil, verifier)

	// Unauthenticated /api/attempts fails with 401; /api/config stays public.
	cfgReq := httptest.NewRequest(http.MethodGet, "/api/config", nil)
	cfgRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(cfgRec, cfgReq)
	if cfgRec.Code != http.StatusOK {
		t.Fatalf("GET /api/config status = %d", cfgRec.Code)
	}

	unauthReq := httptest.NewRequest(http.MethodGet, "/api/attempts", nil)
	unauthRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(unauthRec, unauthReq)
	if unauthRec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", unauthRec.Code)
	}

	tokA := signTestJWT(t, secret, "supabase-user-a")
	tokB := signTestJWT(t, secret, "supabase-user-b")

	// User A creates an attempt.
	createReq := httptest.NewRequest(http.MethodPost, "/api/attempts", bytes.NewBufferString(`{"title":"Two Sum","outcome":"solo","click":"Map complements"}`))
	createReq.Header.Set("Authorization", "Bearer "+tokA)
	createRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(createRec, createReq)
	if createRec.Code != http.StatusCreated {
		t.Fatalf("create status = %d, body = %s", createRec.Code, createRec.Body.String())
	}

	// User B sees 0 attempts and gets 404 when requesting User A's attempt directly.
	listBReq := httptest.NewRequest(http.MethodGet, "/api/attempts", nil)
	listBReq.Header.Set("Authorization", "Bearer "+tokB)
	listBRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(listBRec, listBReq)
	if listBRec.Code != http.StatusOK {
		t.Fatalf("listB status = %d", listBRec.Code)
	}
	var listResp struct {
		Attempts []model.Attempt `json:"attempts"`
	}
	_ = json.NewDecoder(listBRec.Body).Decode(&listResp)
	if len(listResp.Attempts) != 0 {
		t.Fatalf("expected 0 attempts for user B, got %d", len(listResp.Attempts))
	}

	getBReq := httptest.NewRequest(http.MethodGet, "/api/attempts/1", nil)
	getBReq.Header.Set("Authorization", "Bearer "+tokB)
	getBRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(getBRec, getBReq)
	if getBRec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 when user B reads user A attempt, got %d", getBRec.Code)
	}
}

func TestAIQuotaEnforcement429(t *testing.T) {
	t.Setenv("AI_DAILY_HINT_LIMIT", "1")
	srv, cleanup := newTestServer(t)
	defer cleanup()

	req1 := httptest.NewRequest(http.MethodPost, "/api/hints", bytes.NewBufferString(`{"title":"Two Sum","level":1}`))
	rec1 := httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec1, req1)
	if rec1.Code != http.StatusOK {
		t.Fatalf("first hint status = %d, body = %s", rec1.Code, rec1.Body.String())
	}

	req2 := httptest.NewRequest(http.MethodPost, "/api/hints", bytes.NewBufferString(`{"title":"Two Sum","level":2}`))
	rec2 := httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec2, req2)
	if rec2.Code != http.StatusTooManyRequests {
		t.Fatalf("expected 429 on second hint, got %d, body = %s", rec2.Code, rec2.Body.String())
	}
}

func TestBYOKSettingsEndpoints(t *testing.T) {
	conn, err := db.Open(":memory:")
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	defer conn.Close()
	srv := NewServerFull(db.NewStore(conn), nil, nil, nil, nil)

	// Initially unconfigured.
	getReq := httptest.NewRequest(http.MethodGet, "/api/settings/ai", nil)
	getRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(getRec, getReq)
	if getRec.Code != http.StatusOK {
		t.Fatalf("GET /api/settings/ai status = %d", getRec.Code)
	}

	// Save personal OpenAI key.
	putReq := httptest.NewRequest(http.MethodPut, "/api/settings/ai", bytes.NewBufferString(`{"provider":"openai","api_key":"sk-test-1234567890","model":"gpt-4o-mini"}`))
	putRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(putRec, putReq)
	if putRec.Code != http.StatusOK {
		t.Fatalf("PUT /api/settings/ai status = %d, body = %s", putRec.Code, putRec.Body.String())
	}
	var saved map[string]any
	_ = json.NewDecoder(putRec.Body).Decode(&saved)
	if saved["configured"] != true || saved["source"] != "user" || saved["provider"] != "openai" {
		t.Fatalf("unexpected saved settings: %+v", saved)
	}

	// Delete personal key.
	delReq := httptest.NewRequest(http.MethodDelete, "/api/settings/ai", nil)
	delRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(delRec, delReq)
	if delRec.Code != http.StatusOK {
		t.Fatalf("DELETE /api/settings/ai status = %d", delRec.Code)
	}
}
