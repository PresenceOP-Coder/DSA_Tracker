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
