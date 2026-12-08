package db

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	"dsa-tracker/internal/model"
)

const KindAggregateReport = "aggregate_report"

func (s *Store) SaveAggregateReport(ctx context.Context, userID string, res model.AggregateReportResult, modelName string) (*model.AggregateReport, error) {
	userID = normUser(userID)
	raw, err := json.Marshal(res)
	if err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	var id int64
	err = s.db.QueryRowContext(ctx,
		s.q(`INSERT INTO ai_analyses (user_id, attempt_id, kind, result_json, model, created_at)
		VALUES (?, NULL, ?, ?, ?, ?) RETURNING id`),
		userID, KindAggregateReport, string(raw), nullString(modelName), now,
	).Scan(&id)
	if err != nil {
		return nil, err
	}
	return &model.AggregateReport{
		ID:        id,
		Kind:      KindAggregateReport,
		Result:    res,
		Model:     modelName,
		CreatedAt: now,
	}, nil
}

func (s *Store) GetLatestAggregateReport(ctx context.Context, userID string) (*model.AggregateReport, error) {
	userID = normUser(userID)
	var (
		id         int64
		kind       string
		resultJSON string
		modelName  sql.NullString
		createdAt  time.Time
	)
	err := s.db.QueryRowContext(ctx,
		s.q(`SELECT id, kind, result_json, model, created_at
		FROM ai_analyses
		WHERE user_id = ? AND attempt_id IS NULL AND kind = ?
		ORDER BY created_at DESC, id DESC
		LIMIT 1`),
		userID, KindAggregateReport,
	).Scan(&id, &kind, &resultJSON, &modelName, &createdAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}

	var parsed model.AggregateReportResult
	if err := json.Unmarshal([]byte(resultJSON), &parsed); err != nil {
		return nil, err
	}
	return &model.AggregateReport{
		ID:        id,
		Kind:      kind,
		Result:    parsed,
		Model:     modelName.String,
		CreatedAt: createdAt,
	}, nil
}
