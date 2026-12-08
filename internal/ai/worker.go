package ai

import (
	"context"
	"log"
	"sync"
	"time"

	"dsa-tracker/internal/model"
)

type AttemptRepository interface {
	GetAttempt(ctx context.Context, userID string, id int64) (*model.Attempt, error)
	ListRecentOverrides(ctx context.Context, userID string, limit int) ([]FewShotExample, error)
	SaveAttemptAnalysis(ctx context.Context, userID string, attemptID int64, res model.AttemptAnalysisResult, modelName string) (*model.AIAnalysis, error)
	ConsumeAIQuota(ctx context.Context, userID, kind string, dailyLimit int, now time.Time) error
}

type workerJob struct {
	userID    string
	attemptID int64
}

type AnalyzerResolver func(ctx context.Context, userID string) (Analyzer, bool)

// Worker runs asynchronous per-attempt AI analysis in a single background goroutine.
type Worker struct {
	analyzer     Analyzer
	resolver     AnalyzerResolver
	repo         AttemptRepository
	analyzeLimit int
	queue        chan workerJob
	stopOnce     sync.Once
	wg           sync.WaitGroup
}

func NewWorker(analyzer Analyzer, repo AttemptRepository, bufferSize int, analyzeDailyLimit int, resolver AnalyzerResolver) *Worker {
	if bufferSize <= 0 {
		bufferSize = 64
	}
	w := &Worker{
		analyzer:     analyzer,
		resolver:     resolver,
		repo:         repo,
		analyzeLimit: analyzeDailyLimit,
		queue:        make(chan workerJob, bufferSize),
	}
	w.wg.Add(1)
	go w.loop()
	return w
}

func (w *Worker) loop() {
	defer w.wg.Done()
	for job := range w.queue {
		ctx, cancel := context.WithTimeout(context.Background(), 40*time.Second)
		activeAnalyzer := w.analyzer
		isPersonal := false
		if w.resolver != nil {
			if resolved, personal := w.resolver(ctx, job.userID); resolved != nil && resolved.Enabled() {
				activeAnalyzer = resolved
				isPersonal = personal
			}
		}
		if activeAnalyzer == nil || !activeAnalyzer.Enabled() {
			cancel()
			continue
		}
		if !isPersonal {
			if err := w.repo.ConsumeAIQuota(ctx, job.userID, "analyze", w.analyzeLimit, time.Now().UTC()); err != nil {
				log.Printf("ai worker: skipping attempt %d: %v", job.attemptID, err)
				cancel()
				continue
			}
		}
		if _, err := AnalyzeAndSave(ctx, activeAnalyzer, w.repo, job.userID, job.attemptID); err != nil {
			log.Printf("ai worker: analyze attempt %d: %v", job.attemptID, err)
		}
		cancel()
	}
}

func (w *Worker) Enqueue(userID string, attemptID int64) bool {
	if w == nil || ((w.analyzer == nil || !w.analyzer.Enabled()) && w.resolver == nil) {
		return false
	}
	select {
	case w.queue <- workerJob{userID: userID, attemptID: attemptID}:
		return true
	default:
		return false
	}
}

func (w *Worker) Close() {
	if w == nil {
		return
	}
	w.stopOnce.Do(func() {
		close(w.queue)
	})
	w.wg.Wait()
}

// AnalyzeAndSave loads the attempt + calibration overrides, calls the analyzer, and persists the result.
func AnalyzeAndSave(ctx context.Context, analyzer Analyzer, repo AttemptRepository, userID string, attemptID int64) (*model.AIAnalysis, error) {
	if analyzer == nil || !analyzer.Enabled() {
		return nil, ErrNotConfigured
	}
	attempt, err := repo.GetAttempt(ctx, userID, attemptID)
	if err != nil {
		return nil, err
	}
	examples, err := repo.ListRecentOverrides(ctx, userID, 3)
	if err != nil {
		examples = nil
	}
	res, usedModel, err := analyzer.AnalyzeAttempt(ctx, AnalyzeRequest{
		Attempt:  *attempt,
		Examples: examples,
	})
	if err != nil {
		return nil, err
	}
	return repo.SaveAttemptAnalysis(ctx, userID, attemptID, *res, usedModel)
}

type ReportRepository interface {
	GetInsights(ctx context.Context, userID string) (*model.InsightsReport, error)
	ListAttempts(ctx context.Context, userID string, f model.AttemptFilter) ([]model.Attempt, error)
	GetLatestAggregateReport(ctx context.Context, userID string) (*model.AggregateReport, error)
	SaveAggregateReport(ctx context.Context, userID string, res model.AggregateReportResult, modelName string) (*model.AggregateReport, error)
	ListActiveUsers(ctx context.Context) ([]string, error)
}

func GenerateAndSaveReport(ctx context.Context, analyzer Analyzer, repo ReportRepository, userID string) (*model.AggregateReport, error) {
	if analyzer == nil || !analyzer.Enabled() {
		return nil, ErrNotConfigured
	}
	insights, err := repo.GetInsights(ctx, userID)
	if err != nil {
		return nil, err
	}
	recent, err := repo.ListAttempts(ctx, userID, model.AttemptFilter{Limit: 40})
	if err != nil {
		return nil, err
	}
	res, usedModel, err := analyzer.GenerateReport(ctx, ReportRequest{
		Insights:       *insights,
		RecentAttempts: recent,
	})
	if err != nil {
		return nil, err
	}
	return repo.SaveAggregateReport(ctx, userID, *res, usedModel)
}

// StartWeeklyScheduler periodically ensures a weekly aggregate report exists per active user.
func StartWeeklyScheduler(ctx context.Context, analyzer Analyzer, repo ReportRepository) {
	if analyzer == nil || !analyzer.Enabled() {
		return
	}
	checkAndRun := func() {
		runCtx, cancel := context.WithTimeout(ctx, 2*time.Minute)
		defer cancel()

		users, err := repo.ListActiveUsers(runCtx)
		if err != nil {
			return
		}
		for _, userID := range users {
			insights, err := repo.GetInsights(runCtx, userID)
			if err != nil || insights.Summary.TotalAttempts < 5 {
				continue
			}
			latest, err := repo.GetLatestAggregateReport(runCtx, userID)
			if err == nil && time.Since(latest.CreatedAt) < 7*24*time.Hour {
				continue
			}
			if _, err := GenerateAndSaveReport(runCtx, analyzer, repo, userID); err != nil {
				log.Printf("weekly report scheduler (user %s): %v", userID, err)
			}
		}
	}

	go func() {
		checkAndRun()
		ticker := time.NewTicker(6 * time.Hour)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				checkAndRun()
			}
		}
	}()
}
