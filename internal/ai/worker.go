package ai

import (
	"context"
	"log"
	"sync"
	"time"

	"dsa-tracker/internal/model"
)

type AttemptRepository interface {
	GetAttempt(ctx context.Context, id int64) (*model.Attempt, error)
	ListRecentOverrides(ctx context.Context, limit int) ([]FewShotExample, error)
	SaveAttemptAnalysis(ctx context.Context, attemptID int64, res model.AttemptAnalysisResult, modelName string) (*model.AIAnalysis, error)
}

// Worker runs asynchronous per-attempt AI analysis in a single background goroutine.
type Worker struct {
	analyzer Analyzer
	repo     AttemptRepository
	queue    chan int64
	stopOnce sync.Once
	wg       sync.WaitGroup
}

func NewWorker(analyzer Analyzer, repo AttemptRepository, bufferSize int) *Worker {
	if bufferSize <= 0 {
		bufferSize = 64
	}
	w := &Worker{
		analyzer: analyzer,
		repo:     repo,
		queue:    make(chan int64, bufferSize),
	}
	w.wg.Add(1)
	go w.loop()
	return w
}

func (w *Worker) loop() {
	defer w.wg.Done()
	for attemptID := range w.queue {
		ctx, cancel := context.WithTimeout(context.Background(), 40*time.Second)
		if _, err := AnalyzeAndSave(ctx, w.analyzer, w.repo, attemptID); err != nil {
			log.Printf("ai worker: analyze attempt %d: %v", attemptID, err)
		}
		cancel()
	}
}

func (w *Worker) Enqueue(attemptID int64) bool {
	if w == nil || w.analyzer == nil || !w.analyzer.Enabled() {
		return false
	}
	select {
	case w.queue <- attemptID:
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
func AnalyzeAndSave(ctx context.Context, analyzer Analyzer, repo AttemptRepository, attemptID int64) (*model.AIAnalysis, error) {
	if analyzer == nil || !analyzer.Enabled() {
		return nil, ErrNotConfigured
	}
	attempt, err := repo.GetAttempt(ctx, attemptID)
	if err != nil {
		return nil, err
	}
	examples, err := repo.ListRecentOverrides(ctx, 3)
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
	return repo.SaveAttemptAnalysis(ctx, attemptID, *res, usedModel)
}

type ReportRepository interface {
	GetInsights(ctx context.Context) (*model.InsightsReport, error)
	ListAttempts(ctx context.Context, f model.AttemptFilter) ([]model.Attempt, error)
	GetLatestAggregateReport(ctx context.Context) (*model.AggregateReport, error)
	SaveAggregateReport(ctx context.Context, res model.AggregateReportResult, modelName string) (*model.AggregateReport, error)
}

func GenerateAndSaveReport(ctx context.Context, analyzer Analyzer, repo ReportRepository) (*model.AggregateReport, error) {
	if analyzer == nil || !analyzer.Enabled() {
		return nil, ErrNotConfigured
	}
	insights, err := repo.GetInsights(ctx)
	if err != nil {
		return nil, err
	}
	recent, err := repo.ListAttempts(ctx, model.AttemptFilter{Limit: 40})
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
	return repo.SaveAggregateReport(ctx, *res, usedModel)
}

// StartWeeklyScheduler periodically ensures a weekly aggregate report exists when enough attempts are logged.
func StartWeeklyScheduler(ctx context.Context, analyzer Analyzer, repo ReportRepository) {
	if analyzer == nil || !analyzer.Enabled() {
		return
	}
	checkAndRun := func() {
		runCtx, cancel := context.WithTimeout(ctx, 45*time.Second)
		defer cancel()

		insights, err := repo.GetInsights(runCtx)
		if err != nil || insights.Summary.TotalAttempts < 5 {
			return
		}
		latest, err := repo.GetLatestAggregateReport(runCtx)
		if err == nil && time.Since(latest.CreatedAt) < 7*24*time.Hour {
			return
		}
		if _, err := GenerateAndSaveReport(runCtx, analyzer, repo); err != nil {
			log.Printf("weekly report scheduler: %v", err)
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
