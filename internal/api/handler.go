package api

import (
	"context"
	"encoding/json"
	"errors"
	"io/fs"
	"net/http"
	"strconv"
	"strings"
	"time"

	"dsa-tracker/internal/ai"
	"dsa-tracker/internal/auth"
	"dsa-tracker/internal/db"
	"dsa-tracker/internal/meta"
	"dsa-tracker/internal/model"
)

type Server struct {
	store    *db.Store
	staticFS fs.FS
	analyzer ai.Analyzer
	worker   *ai.Worker
	verifier *auth.Verifier
	quota    db.AIQuotaConfig
	mux      *http.ServeMux
}

func NewServer(store *db.Store, staticFS fs.FS) *Server {
	return NewServerFull(store, staticFS, nil, nil, nil)
}

func NewServerWithAI(store *db.Store, staticFS fs.FS, analyzer ai.Analyzer, worker *ai.Worker) *Server {
	return NewServerFull(store, staticFS, analyzer, worker, nil)
}

func NewServerFull(store *db.Store, staticFS fs.FS, analyzer ai.Analyzer, worker *ai.Worker, verifier *auth.Verifier) *Server {
	s := &Server{
		store:    store,
		staticFS: staticFS,
		analyzer: analyzer,
		worker:   worker,
		verifier: verifier,
		quota:    db.DefaultAIQuotaFromEnv(),
		mux:      http.NewServeMux(),
	}
	s.routes()
	return s
}

func decodeJSON(w http.ResponseWriter, r *http.Request, dst any) error {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20) // 1 MB cap
	return json.NewDecoder(r.Body).Decode(dst)
}

func (s *Server) Handler() http.Handler {
	return s.mux
}

func (s *Server) protect(h http.HandlerFunc) http.HandlerFunc {
	if s.verifier == nil {
		return func(w http.ResponseWriter, r *http.Request) {
			h(w, r.WithContext(auth.WithUserID(r.Context(), auth.DefaultLocalUserID)))
		}
	}
	return s.verifier.Middleware(h)
}

func (s *Server) routes() {
	// Public routes
	s.mux.HandleFunc("GET /api/health", s.handleHealth)
	s.mux.HandleFunc("GET /api/config", s.handleConfig)
	s.mux.HandleFunc("GET /api/taxonomy", s.handleTaxonomy)

	// Protected routes (user-scoped)
	s.mux.HandleFunc("GET /api/patterns", s.protect(s.handleListPatterns))
	s.mux.HandleFunc("GET /api/meta/parse", s.protect(s.handleParseMeta))

	s.mux.HandleFunc("POST /api/attempts", s.protect(s.handleCreateAttempt))
	s.mux.HandleFunc("GET /api/attempts", s.protect(s.handleListAttempts))
	s.mux.HandleFunc("GET /api/attempts/{id}", s.protect(s.handleGetAttempt))
	s.mux.HandleFunc("PATCH /api/attempts/{id}", s.protect(s.handleUpdateAttempt))
	s.mux.HandleFunc("DELETE /api/attempts/{id}", s.protect(s.handleDeleteAttempt))
	s.mux.HandleFunc("POST /api/attempts/{id}/stuck", s.protect(s.handleAddStuckEvent))

	s.mux.HandleFunc("GET /api/reviews/due", s.protect(s.handleListDueReviews))
	s.mux.HandleFunc("POST /api/reviews/{id}/answer", s.protect(s.handleAnswerReview))
	s.mux.HandleFunc("GET /api/insights", s.protect(s.handleGetInsights))
	s.mux.HandleFunc("POST /api/attempts/{id}/analyze", s.protect(s.handleAnalyzeAttempt))
	s.mux.HandleFunc("POST /api/analyses/{id}/verdict", s.protect(s.handleSetVerdict))
	s.mux.HandleFunc("GET /api/attempts/{id}/similar", s.protect(s.handleSimilarForAttempt))
	s.mux.HandleFunc("POST /api/similar", s.protect(s.handleSimilarSearch))
	s.mux.HandleFunc("POST /api/reports", s.protect(s.handleGenerateReport))
	s.mux.HandleFunc("GET /api/reports/latest", s.protect(s.handleGetLatestReport))
	s.mux.HandleFunc("POST /api/hints", s.protect(s.handleGenerateHint))
	s.mux.HandleFunc("GET /api/settings/ai", s.protect(s.handleGetAISettings))
	s.mux.HandleFunc("PUT /api/settings/ai", s.protect(s.handleSaveAISettings))
	s.mux.HandleFunc("DELETE /api/settings/ai", s.protect(s.handleDeleteAISettings))

	if s.staticFS != nil {
		s.mux.HandleFunc("/", s.handleSPA)
	}
}

func writeJSON(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(data)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func parseID(r *http.Request) (int64, error) {
	return strconv.ParseInt(r.PathValue("id"), 10, 64)
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	aiEnabled := s.analyzer != nil && s.analyzer.Enabled()
	aiModel := ""
	if aiEnabled {
		aiModel = s.analyzer.ModelName()
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"status":       "ok",
		"ai_enabled":   aiEnabled,
		"ai_model":     aiModel,
		"auth_enabled": s.verifier != nil && s.verifier.Enabled(),
	})
}

func (s *Server) handleConfig(w http.ResponseWriter, r *http.Request) {
	authEnabled := s.verifier != nil && s.verifier.Enabled()
	supaURL := ""
	supaAnon := ""
	if s.verifier != nil {
		supaURL = s.verifier.SupabaseURL()
		supaAnon = s.verifier.AnonKey()
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"auth_enabled":      authEnabled,
		"supabase_url":      supaURL,
		"supabase_anon_key": supaAnon,
		"ai_enabled":        s.analyzer != nil && s.analyzer.Enabled(),
	})
}

func (s *Server) handleTaxonomy(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"mistake_types": model.MistakeTaxonomy,
		"outcomes":      []string{"solo", "hint", "saw_solution", "gave_up"},
		"difficulties":  []string{"Easy", "Medium", "Hard"},
	})
}

func (s *Server) handleListPatterns(w http.ResponseWriter, r *http.Request) {
	userID := auth.UserIDFromContext(r.Context())
	patterns, err := s.store.ListPatterns(r.Context(), userID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"patterns": patterns})
}

func (s *Server) handleParseMeta(w http.ResponseWriter, r *http.Request) {
	rawURL := r.URL.Query().Get("url")
	if strings.TrimSpace(rawURL) == "" {
		writeError(w, http.StatusBadRequest, "url query parameter is required")
		return
	}
	parsed := meta.ParseURL(r.Context(), rawURL, true)
	writeJSON(w, http.StatusOK, parsed)
}

func (s *Server) handleCreateAttempt(w http.ResponseWriter, r *http.Request) {
	userID := auth.UserIDFromContext(r.Context())
	var in model.CreateAttemptInput
	if err := decodeJSON(w, r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}
	if in.URL != "" && (in.Title == "" || in.Platform == "") {
		parsed := meta.ParseURL(r.Context(), in.URL, false)
		if in.Platform == "" {
			in.Platform = parsed.Platform
		}
		if in.Title == "" {
			in.Title = parsed.Title
		}
	}

	attempt, err := s.store.CreateAttempt(r.Context(), userID, in)
	if err != nil {
		if errors.Is(err, db.ErrValidation) {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	if s.worker != nil {
		s.worker.Enqueue(userID, attempt.ID)
	}
	writeJSON(w, http.StatusCreated, attempt)
}

func (s *Server) handleListAttempts(w http.ResponseWriter, r *http.Request) {
	userID := auth.UserIDFromContext(r.Context())
	q := r.URL.Query()
	limit, _ := strconv.Atoi(q.Get("limit"))
	offset, _ := strconv.Atoi(q.Get("offset"))

	attempts, err := s.store.ListAttempts(r.Context(), userID, model.AttemptFilter{
		Query:       q.Get("q"),
		Pattern:     q.Get("pattern"),
		MistakeType: q.Get("mistake_type"),
		Outcome:     q.Get("outcome"),
		Difficulty:  q.Get("difficulty"),
		Limit:       limit,
		Offset:      offset,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"attempts": attempts})
}

func (s *Server) handleGetAttempt(w http.ResponseWriter, r *http.Request) {
	userID := auth.UserIDFromContext(r.Context())
	id, err := parseID(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid attempt id")
		return
	}
	attempt, err := s.store.GetAttempt(r.Context(), userID, id)
	if err != nil {
		if errors.Is(err, db.ErrNotFound) {
			writeError(w, http.StatusNotFound, "attempt not found")
			return
		}
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, attempt)
}

func (s *Server) handleUpdateAttempt(w http.ResponseWriter, r *http.Request) {
	userID := auth.UserIDFromContext(r.Context())
	id, err := parseID(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid attempt id")
		return
	}
	var in model.UpdateAttemptInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}
	attempt, err := s.store.UpdateAttempt(r.Context(), userID, id, in)
	if err != nil {
		switch {
		case errors.Is(err, db.ErrNotFound):
			writeError(w, http.StatusNotFound, "attempt not found")
		case errors.Is(err, db.ErrValidation):
			writeError(w, http.StatusBadRequest, err.Error())
		default:
			writeError(w, http.StatusInternalServerError, err.Error())
		}
		return
	}
	writeJSON(w, http.StatusOK, attempt)
}

func (s *Server) handleDeleteAttempt(w http.ResponseWriter, r *http.Request) {
	userID := auth.UserIDFromContext(r.Context())
	id, err := parseID(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid attempt id")
		return
	}
	if err := s.store.DeleteAttempt(r.Context(), userID, id); err != nil {
		if errors.Is(err, db.ErrNotFound) {
			writeError(w, http.StatusNotFound, "attempt not found")
			return
		}
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleAddStuckEvent(w http.ResponseWriter, r *http.Request) {
	userID := auth.UserIDFromContext(r.Context())
	id, err := parseID(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid attempt id")
		return
	}
	var in model.StuckEventInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}
	ev, err := s.store.AddStuckEvent(r.Context(), userID, id, in)
	if err != nil {
		if errors.Is(err, db.ErrNotFound) {
			writeError(w, http.StatusNotFound, "attempt not found")
			return
		}
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusCreated, ev)
}

func (s *Server) handleListDueReviews(w http.ResponseWriter, r *http.Request) {
	userID := auth.UserIDFromContext(r.Context())
	includeAll := r.URL.Query().Get("all") == "true"
	resp, err := s.store.ListDueReviews(r.Context(), userID, time.Now().UTC(), includeAll)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) handleAnswerReview(w http.ResponseWriter, r *http.Request) {
	userID := auth.UserIDFromContext(r.Context())
	id, err := parseID(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid review id")
		return
	}
	var in model.ReviewAnswerInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}
	card, err := s.store.AnswerReview(r.Context(), userID, id, in.Rating, time.Now().UTC())
	if err != nil {
		switch {
		case errors.Is(err, db.ErrNotFound):
			writeError(w, http.StatusNotFound, "review card not found")
		case errors.Is(err, db.ErrValidation):
			writeError(w, http.StatusBadRequest, err.Error())
		default:
			writeError(w, http.StatusInternalServerError, err.Error())
		}
		return
	}
	writeJSON(w, http.StatusOK, card)
}

func (s *Server) handleGetInsights(w http.ResponseWriter, r *http.Request) {
	userID := auth.UserIDFromContext(r.Context())
	report, err := s.store.GetInsights(r.Context(), userID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, report)
}

func (s *Server) resolveAnalyzer(ctx context.Context, userID string) (ai.Analyzer, bool) {
	if s.store != nil {
		if cfg, err := s.store.GetUserAISettings(ctx, userID); err == nil {
			if client, err := ai.NewProviderClient(cfg.Provider, cfg.APIKey, cfg.Model); err == nil && client.Enabled() {
				return client, true
			}
		}
	}
	return s.analyzer, false
}

func (s *Server) handleAnalyzeAttempt(w http.ResponseWriter, r *http.Request) {
	userID := auth.UserIDFromContext(r.Context())
	id, err := parseID(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid attempt id")
		return
	}
	analyzer, isPersonal := s.resolveAnalyzer(r.Context(), userID)
	if analyzer == nil || !analyzer.Enabled() {
		writeError(w, http.StatusServiceUnavailable, "No AI key configured — add your API key in Settings")
		return
	}

	if !isPersonal {
		if err := s.store.ConsumeAIQuota(r.Context(), userID, "analyze", s.quota.AnalyzeDailyLimit, time.Now().UTC()); err != nil {
			if errors.Is(err, db.ErrQuotaExceeded) {
				writeError(w, http.StatusTooManyRequests, err.Error())
				return
			}
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
	}

	analysis, err := ai.AnalyzeAndSave(r.Context(), analyzer, s.store, userID, id)
	if err != nil {
		if errors.Is(err, db.ErrNotFound) {
			writeError(w, http.StatusNotFound, "attempt not found")
			return
		}
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusCreated, analysis)
}

func (s *Server) handleSetVerdict(w http.ResponseWriter, r *http.Request) {
	userID := auth.UserIDFromContext(r.Context())
	id, err := parseID(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid analysis id")
		return
	}
	var in db.VerdictInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}
	updated, err := s.store.SetAnalysisVerdict(r.Context(), userID, id, in)
	if err != nil {
		switch {
		case errors.Is(err, db.ErrNotFound):
			writeError(w, http.StatusNotFound, "analysis not found")
		case errors.Is(err, db.ErrValidation):
			writeError(w, http.StatusBadRequest, err.Error())
		default:
			writeError(w, http.StatusInternalServerError, err.Error())
		}
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

func (s *Server) handleSimilarForAttempt(w http.ResponseWriter, r *http.Request) {
	userID := auth.UserIDFromContext(r.Context())
	id, err := parseID(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid attempt id")
		return
	}
	similar, err := s.store.FindSimilarForAttempt(r.Context(), userID, id, 5)
	if err != nil {
		if errors.Is(err, db.ErrNotFound) {
			writeError(w, http.StatusNotFound, "attempt not found")
			return
		}
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"similar": similar})
}

func (s *Server) handleSimilarSearch(w http.ResponseWriter, r *http.Request) {
	userID := auth.UserIDFromContext(r.Context())
	var in model.SimilarSearchInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}
	similar, err := s.store.FindSimilar(r.Context(), userID, in, 5)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"similar": similar})
}

func (s *Server) handleGenerateReport(w http.ResponseWriter, r *http.Request) {
	userID := auth.UserIDFromContext(r.Context())
	analyzer, isPersonal := s.resolveAnalyzer(r.Context(), userID)
	if analyzer == nil || !analyzer.Enabled() {
		writeError(w, http.StatusServiceUnavailable, "No AI key configured — add your API key in Settings")
		return
	}
	if !isPersonal {
		if err := s.store.ConsumeAIQuota(r.Context(), userID, "report", s.quota.ReportDailyLimit, time.Now().UTC()); err != nil {
			if errors.Is(err, db.ErrQuotaExceeded) {
				writeError(w, http.StatusTooManyRequests, err.Error())
				return
			}
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
	}
	report, err := ai.GenerateAndSaveReport(r.Context(), analyzer, s.store, userID)
	if err != nil {
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusCreated, report)
}

func (s *Server) handleGetLatestReport(w http.ResponseWriter, r *http.Request) {
	userID := auth.UserIDFromContext(r.Context())
	report, err := s.store.GetLatestAggregateReport(r.Context(), userID)
	if err != nil {
		if errors.Is(err, db.ErrNotFound) {
			writeJSON(w, http.StatusOK, map[string]any{"report": nil})
			return
		}
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"report": report})
}

func (s *Server) handleGenerateHint(w http.ResponseWriter, r *http.Request) {
	userID := auth.UserIDFromContext(r.Context())
	analyzer, isPersonal := s.resolveAnalyzer(r.Context(), userID)
	if analyzer == nil || !analyzer.Enabled() {
		writeError(w, http.StatusServiceUnavailable, "No AI key configured — add your API key in Settings")
		return
	}
	var req model.HintRequest
	if err := decodeJSON(w, r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}
	if !isPersonal {
		if err := s.store.ConsumeAIQuota(r.Context(), userID, "hint", s.quota.HintDailyLimit, time.Now().UTC()); err != nil {
			if errors.Is(err, db.ErrQuotaExceeded) {
				writeError(w, http.StatusTooManyRequests, err.Error())
				return
			}
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
	}
	hint, err := analyzer.GenerateHint(r.Context(), req)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, hint)
}

func (s *Server) aiSettingsResponse(ctx context.Context, userID string) map[string]any {
	if cfg, err := s.store.GetUserAISettings(ctx, userID); err == nil {
		modelName := cfg.Model
		if modelName == "" {
			modelName = ai.DefaultModelForProvider(cfg.Provider)
		}
		return map[string]any{
			"configured": true,
			"source":     "user",
			"provider":   cfg.Provider,
			"model":      modelName,
			"masked_key": cfg.MaskedKey,
		}
	}
	if s.analyzer != nil && s.analyzer.Enabled() {
		return map[string]any{
			"configured": true,
			"source":     "server",
			"provider":   "anthropic",
			"model":      s.analyzer.ModelName(),
			"masked_key": "server-env",
		}
	}
	return map[string]any{
		"configured": false,
		"source":     "none",
		"provider":   "anthropic",
		"model":      "",
		"masked_key": "",
	}
}

func (s *Server) handleGetAISettings(w http.ResponseWriter, r *http.Request) {
	userID := auth.UserIDFromContext(r.Context())
	writeJSON(w, http.StatusOK, s.aiSettingsResponse(r.Context(), userID))
}

func (s *Server) handleSaveAISettings(w http.ResponseWriter, r *http.Request) {
	userID := auth.UserIDFromContext(r.Context())
	var in struct {
		Provider string `json:"provider"`
		APIKey   string `json:"api_key"`
		Model    string `json:"model"`
	}
	if err := decodeJSON(w, r, &in); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON payload")
		return
	}
	if _, err := s.store.SaveUserAISettings(r.Context(), userID, in.Provider, in.APIKey, in.Model); err != nil {
		if errors.Is(err, db.ErrValidation) {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, s.aiSettingsResponse(r.Context(), userID))
}

func (s *Server) handleDeleteAISettings(w http.ResponseWriter, r *http.Request) {
	userID := auth.UserIDFromContext(r.Context())
	if err := s.store.DeleteUserAISettings(r.Context(), userID); err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, s.aiSettingsResponse(r.Context(), userID))
}

func (s *Server) handleSPA(w http.ResponseWriter, r *http.Request) {
	if strings.HasPrefix(r.URL.Path, "/api/") {
		writeError(w, http.StatusNotFound, "endpoint not found")
		return
	}

	path := strings.TrimPrefix(r.URL.Path, "/")
	if path != "" {
		if f, err := s.staticFS.Open(path); err == nil {
			_ = f.Close()
			http.FileServerFS(s.staticFS).ServeHTTP(w, r)
			return
		}
	}

	indexBytes, err := fs.ReadFile(s.staticFS, "index.html")
	if err != nil {
		http.Error(w, "frontend assets not built", http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_, _ = w.Write(indexBytes)
}
