package db

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"dsa-tracker/internal/ai"
	"dsa-tracker/internal/model"
)

const KindAttemptAnalysis = "attempt_analysis"

func (s *Store) SaveAttemptAnalysis(ctx context.Context, attemptID int64, res model.AttemptAnalysisResult, modelName string) (*model.AIAnalysis, error) {
	if _, err := s.GetAttempt(ctx, attemptID); err != nil {
		return nil, err
	}

	rawJSON, err := json.Marshal(res)
	if err != nil {
		return nil, err
	}
	now := time.Now().UTC()

	dbRes, err := s.db.ExecContext(ctx,
		`INSERT INTO ai_analyses (attempt_id, kind, result_json, model, created_at)
		VALUES (?, ?, ?, ?, ?)`,
		attemptID, KindAttemptAnalysis, string(rawJSON), nullString(modelName), now,
	)
	if err != nil {
		return nil, err
	}
	id, err := dbRes.LastInsertId()
	if err != nil {
		return nil, err
	}
	return s.GetAnalysis(ctx, id)
}

func scanAnalysisRow(scanner interface{ Scan(...any) error }) (model.AIAnalysis, error) {
	var out model.AIAnalysis
	var (
		attemptID   sql.NullInt64
		resultJSON  string
		modelName   sql.NullString
		userVerdict sql.NullString
	)
	err := scanner.Scan(&out.ID, &attemptID, &out.Kind, &resultJSON, &modelName, &userVerdict, &out.CreatedAt)
	if err != nil {
		return out, err
	}
	if attemptID.Valid {
		v := attemptID.Int64
		out.AttemptID = &v
	}
	out.Model = modelName.String
	if err := json.Unmarshal([]byte(resultJSON), &out.Result); err != nil {
		return out, err
	}
	if userVerdict.Valid && strings.TrimSpace(userVerdict.String) != "" {
		var v model.AnalysisVerdict
		if err := json.Unmarshal([]byte(userVerdict.String), &v); err == nil {
			out.UserVerdict = &v
		}
	}
	return out, nil
}

func (s *Store) GetAnalysis(ctx context.Context, id int64) (*model.AIAnalysis, error) {
	row := s.db.QueryRowContext(ctx,
		`SELECT id, attempt_id, kind, result_json, model, user_verdict, created_at
		FROM ai_analyses
		WHERE id = ?`, id,
	)
	out, err := scanAnalysisRow(row)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return &out, nil
}

type VerdictInput struct {
	Status         string `json:"status"`
	MistakeType    string `json:"mistake_type"`
	BugClass       string `json:"bug_class"`
	Note           string `json:"note"`
	ApplyToAttempt bool   `json:"apply_to_attempt"`
}

func (s *Store) SetAnalysisVerdict(ctx context.Context, id int64, in VerdictInput) (*model.AIAnalysis, error) {
	existing, err := s.GetAnalysis(ctx, id)
	if err != nil {
		return nil, err
	}

	status := strings.ToLower(strings.TrimSpace(in.Status))
	if status != "confirmed" && status != "overridden" {
		return nil, fmt.Errorf("%w: status must be confirmed or overridden", ErrValidation)
	}
	mt := strings.TrimSpace(in.MistakeType)
	if mt != "" && !model.IsValidMistakeType(mt) {
		return nil, fmt.Errorf("%w: invalid mistake_type %q", ErrValidation, mt)
	}

	verdict := model.AnalysisVerdict{
		Status:         status,
		MistakeType:    mt,
		BugClass:       strings.TrimSpace(in.BugClass),
		Note:           strings.TrimSpace(in.Note),
		ApplyToAttempt: in.ApplyToAttempt,
		DecidedAt:      time.Now().UTC(),
	}
	if status == "confirmed" && verdict.MistakeType == "" {
		verdict.MistakeType = existing.Result.SuggestedMistakeType
	}
	if status == "confirmed" && verdict.BugClass == "" {
		verdict.BugClass = existing.Result.BugClass
	}

	rawVerdict, err := json.Marshal(verdict)
	if err != nil {
		return nil, err
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	if _, err := tx.ExecContext(ctx,
		`UPDATE ai_analyses SET user_verdict = ? WHERE id = ?`,
		string(rawVerdict), id,
	); err != nil {
		return nil, err
	}

	if in.ApplyToAttempt && existing.AttemptID != nil && verdict.MistakeType != "" {
		if _, err := tx.ExecContext(ctx,
			`UPDATE attempts SET mistake_type = ? WHERE id = ?`,
			verdict.MistakeType, *existing.AttemptID,
		); err != nil {
			return nil, err
		}
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}

	return s.GetAnalysis(ctx, id)
}

// ListRecentOverrides returns recent user-overridden analyses to feed as few-shot calibration examples.
func (s *Store) ListRecentOverrides(ctx context.Context, limit int) ([]ai.FewShotExample, error) {
	if limit <= 0 {
		limit = 3
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT p.title, a.click, aa.result_json, aa.user_verdict
		FROM ai_analyses aa
		JOIN attempts a ON a.id = aa.attempt_id
		JOIN problems p ON p.id = a.problem_id
		WHERE aa.kind = ? AND aa.user_verdict IS NOT NULL
		ORDER BY aa.created_at DESC, aa.id DESC
		LIMIT 20`,
		KindAttemptAnalysis,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []ai.FewShotExample
	for rows.Next() {
		var (
			title      string
			click      string
			resultJSON string
			verdictStr string
		)
		if err := rows.Scan(&title, &click, &resultJSON, &verdictStr); err != nil {
			return nil, err
		}
		var res model.AttemptAnalysisResult
		var ver model.AnalysisVerdict
		if err := json.Unmarshal([]byte(resultJSON), &res); err != nil {
			continue
		}
		if err := json.Unmarshal([]byte(verdictStr), &ver); err != nil {
			continue
		}
		if ver.Status != "overridden" || ver.MistakeType == "" {
			continue
		}
		out = append(out, ai.FewShotExample{
			ProblemTitle:         title,
			Click:                click,
			AISuggestedMistake:   res.SuggestedMistakeType,
			CorrectedMistakeType: ver.MistakeType,
			CorrectedBugClass:    ver.BugClass,
		})
		if len(out) >= limit {
			break
		}
	}
	return out, rows.Err()
}
