package db

import (
	"context"
	"sort"
	"strings"
	"time"

	"dsa-tracker/internal/ai"
	"dsa-tracker/internal/model"
)

func (s *Store) FindSimilarForAttempt(ctx context.Context, userID string, attemptID int64, limit int) ([]model.SimilarAttempt, error) {
	userID = normUser(userID)
	a, err := s.GetAttempt(ctx, userID, attemptID)
	if err != nil {
		return nil, err
	}
	return s.FindSimilar(ctx, userID, model.SimilarSearchInput{
		Click:         a.Click,
		StuckReason:   a.StuckReason,
		FirstInstinct: a.FirstInstinct,
		MistakeType:   a.MistakeType,
		Patterns:      a.Patterns,
		ExcludeID:     a.ID,
	}, limit)
}

func (s *Store) FindSimilar(ctx context.Context, userID string, in model.SimilarSearchInput, limit int) ([]model.SimilarAttempt, error) {
	userID = normUser(userID)
	if limit <= 0 || limit > 20 {
		limit = 5
	}

	queryVec := ai.EmbedText(in.Click, in.StuckReason, in.FirstInstinct)
	hasQueryText := strings.TrimSpace(in.Click+in.StuckReason+in.FirstInstinct) != ""

	patSet := make(map[string]bool, len(in.Patterns))
	for _, p := range in.Patterns {
		lp := strings.ToLower(strings.TrimSpace(p))
		if lp != "" {
			patSet[lp] = true
		}
	}

	rows, err := s.db.QueryContext(ctx, s.q(`
		SELECT
			a.id, p.title, a.outcome, COALESCE(a.mistake_type, ''), a.click,
			COALESCE(a.stuck_reason, ''), COALESCE(a.first_instinct, ''), a.started_at, e.vector
		FROM attempts a
		JOIN problems p ON p.id = a.problem_id
		LEFT JOIN embeddings e ON e.attempt_id = a.id
		WHERE a.user_id = ? AND a.id != ?
		ORDER BY a.started_at DESC, a.id DESC
		LIMIT 1000
	`), userID, in.ExcludeID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	type candidate struct {
		item model.SimilarAttempt
	}
	var candidates []candidate

	for rows.Next() {
		var (
			id          int64
			title       string
			outcome     string
			mistakeType string
			click       string
			stuckReason string
			instinct    string
			startedAt   time.Time
			vecBlob     []byte
		)
		if err := rows.Scan(&id, &title, &outcome, &mistakeType, &click, &stuckReason, &instinct, &startedAt, &vecBlob); err != nil {
			return nil, err
		}

		var cos float64
		if hasQueryText {
			var candVec []float32
			if len(vecBlob) > 0 {
				candVec = ai.DecodeVector(vecBlob)
			} else {
				candVec = ai.EmbedText(click, stuckReason, instinct)
			}
			cos = ai.CosineSimilarity(queryVec, candVec)
		}

		candidates = append(candidates, candidate{
			item: model.SimilarAttempt{
				AttemptID:    id,
				ProblemTitle: title,
				Outcome:      outcome,
				MistakeType:  mistakeType,
				Click:        click,
				StuckReason:  stuckReason,
				Patterns:     []string{},
				Score:        cos,
				Reasons:      []string{},
				StartedAt:    startedAt,
			},
		})
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	if len(candidates) == 0 {
		return []model.SimilarAttempt{}, nil
	}

	patMap := make(map[int64][]string)
	pRows, err := s.db.QueryContext(ctx, s.q(`
		SELECT ap.attempt_id, pat.name
		FROM attempt_patterns ap
		JOIN patterns pat ON pat.id = ap.pattern_id
		WHERE pat.user_id = ?
	`), userID)
	if err != nil {
		return nil, err
	}
	defer pRows.Close()
	for pRows.Next() {
		var aid int64
		var name string
		if err := pRows.Scan(&aid, &name); err != nil {
			return nil, err
		}
		patMap[aid] = append(patMap[aid], name)
	}
	if err := pRows.Err(); err != nil {
		return nil, err
	}

	var matched []model.SimilarAttempt
	mtNorm := strings.TrimSpace(in.MistakeType)

	for i := range candidates {
		c := &candidates[i].item
		c.Patterns = patMap[c.AttemptID]
		if c.Patterns == nil {
			c.Patterns = []string{}
		}

		score := c.Score * 0.65
		if c.Score >= 0.18 {
			c.Reasons = append(c.Reasons, "Similar click / stuck reasoning")
		}

		if mtNorm != "" && c.MistakeType == mtNorm {
			score += 0.25
			c.Reasons = append(c.Reasons, "Same mistake type")
		}

		sharedPatterns := 0
		for _, p := range c.Patterns {
			if patSet[strings.ToLower(p)] {
				sharedPatterns++
			}
		}
		if sharedPatterns > 0 {
			bonus := 0.15 * float64(sharedPatterns)
			if bonus > 0.30 {
				bonus = 0.30
			}
			score += bonus
			c.Reasons = append(c.Reasons, "Shared pattern")
		}

		c.Score = round2(score)
		if c.Score >= 0.20 || len(c.Reasons) > 0 && c.Score >= 0.15 {
			matched = append(matched, *c)
		}
	}

	sort.Slice(matched, func(i, j int) bool {
		if matched[i].Score != matched[j].Score {
			return matched[i].Score > matched[j].Score
		}
		return matched[i].StartedAt.After(matched[j].StartedAt)
	})
	if len(matched) > limit {
		matched = matched[:limit]
	}
	if matched == nil {
		matched = []model.SimilarAttempt{}
	}
	return matched, nil
}
