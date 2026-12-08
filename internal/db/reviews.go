package db

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"dsa-tracker/internal/model"
	"dsa-tracker/internal/review"
)

func computeNextIntervals(intervalDays, ease float64, reps int, now time.Time) model.ReviewIntervals {
	state := review.CardState{
		IntervalDays: intervalDays,
		Ease:         ease,
		Repetitions:  reps,
	}
	again, _ := review.Schedule(state, review.RatingAgain, now)
	hard, _ := review.Schedule(state, review.RatingHard, now)
	good, _ := review.Schedule(state, review.RatingGood, now)
	easy, _ := review.Schedule(state, review.RatingEasy, now)
	return model.ReviewIntervals{
		AgainDays: again.IntervalDays,
		HardDays:  hard.IntervalDays,
		GoodDays:  good.IntervalDays,
		EasyDays:  easy.IntervalDays,
	}
}

func (s *Store) ListDueReviews(ctx context.Context, userID string, now time.Time, includeAll bool) (*model.DueReviewsResponse, error) {
	userID = normUser(userID)
	nowUTC := now.UTC()

	var totalCards int
	if err := s.db.QueryRowContext(ctx,
		s.q(`SELECT COUNT(*) FROM reviews r JOIN attempts a ON a.id = r.attempt_id WHERE a.user_id = ?`),
		userID,
	).Scan(&totalCards); err != nil {
		return nil, err
	}

	var dueCount int
	if err := s.db.QueryRowContext(ctx,
		s.q(`SELECT COUNT(*) FROM reviews r JOIN attempts a ON a.id = r.attempt_id WHERE a.user_id = ? AND r.due_at <= ?`),
		userID, nowUTC,
	).Scan(&dueCount); err != nil {
		return nil, err
	}

	var nextDueAt *time.Time
	var nextDue time.Time
	err := s.db.QueryRowContext(ctx,
		s.q(`SELECT r.due_at FROM reviews r JOIN attempts a ON a.id = r.attempt_id WHERE a.user_id = ? AND r.due_at > ? ORDER BY r.due_at ASC LIMIT 1`),
		userID, nowUTC,
	).Scan(&nextDue)
	if err == nil {
		t := nextDue.UTC()
		nextDueAt = &t
	} else if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}

	query := `SELECT
		r.id, r.attempt_id, r.due_at, r.interval_days, r.ease, r.repetitions, r.last_result, r.last_reviewed_at,
		a.id, a.problem_id, a.started_at, a.duration_sec, a.outcome,
		a.first_instinct, a.stuck_reason, a.click, a.mistake_type, a.confidence,
		a.failed_code, a.final_code, a.notes, a.hint_level,
		p.id, p.platform, p.title, p.url, p.difficulty, p.created_at
	FROM reviews r
	JOIN attempts a ON a.id = r.attempt_id
	JOIN problems p ON p.id = a.problem_id
	WHERE a.user_id = ?`

	args := []any{userID}
	if !includeAll {
		query += ` AND r.due_at <= ?`
		args = append(args, nowUTC)
	}
	query += ` ORDER BY r.due_at ASC, r.id ASC`

	rows, err := s.db.QueryContext(ctx, s.q(query), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var cards []model.ReviewCard
	var attempts []model.Attempt

	for rows.Next() {
		var card model.ReviewCard
		var lastResult sql.NullString
		var lastReviewed sql.NullTime

		var a model.Attempt
		var (
			pPlatform   sql.NullString
			pURL        sql.NullString
			pDifficulty sql.NullString
			durSec      sql.NullInt64
			instinct    sql.NullString
			stuckReason sql.NullString
			mistakeType sql.NullString
			confidence  sql.NullInt64
			failedCode  sql.NullString
			finalCode   sql.NullString
			notes       sql.NullString
		)

		err := rows.Scan(
			&card.ID, &card.AttemptID, &card.DueAt, &card.IntervalDays, &card.Ease, &card.Repetitions, &lastResult, &lastReviewed,
			&a.ID, &a.ProblemID, &a.StartedAt, &durSec, &a.Outcome,
			&instinct, &stuckReason, &a.Click, &mistakeType, &confidence,
			&failedCode, &finalCode, &notes, &a.HintLevel,
			&a.Problem.ID, &pPlatform, &a.Problem.Title, &pURL, &pDifficulty, &a.Problem.CreatedAt,
		)
		if err != nil {
			return nil, err
		}

		card.LastResult = lastResult.String
		if lastReviewed.Valid {
			t := lastReviewed.Time.UTC()
			card.LastReviewedAt = &t
		}
		card.ResolveBlind = card.LastResult == string(review.RatingAgain) ||
			(card.LastReviewedAt != nil && card.Ease <= 2.3 && card.Repetitions == 0)
		card.NextIntervals = computeNextIntervals(card.IntervalDays, card.Ease, card.Repetitions, nowUTC)

		a.Problem.Platform = pPlatform.String
		a.Problem.URL = pURL.String
		a.Problem.Difficulty = pDifficulty.String
		if durSec.Valid {
			v := int(durSec.Int64)
			a.DurationSec = &v
		}
		a.FirstInstinct = instinct.String
		a.StuckReason = stuckReason.String
		a.MistakeType = mistakeType.String
		if confidence.Valid {
			v := int(confidence.Int64)
			a.Confidence = &v
		}
		a.FailedCode = failedCode.String
		a.FinalCode = finalCode.String
		a.Notes = notes.String
		a.Patterns = []string{}
		a.StuckEvents = []model.StuckEvent{}
		a.Analyses = []model.AIAnalysis{}

		cards = append(cards, card)
		attempts = append(attempts, a)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	if err := s.hydrateAttempts(ctx, attempts); err != nil {
		return nil, err
	}
	for i := range cards {
		cards[i].Attempt = attempts[i]
	}
	if cards == nil {
		cards = []model.ReviewCard{}
	}

	return &model.DueReviewsResponse{
		Cards:      cards,
		DueCount:   dueCount,
		TotalCards: totalCards,
		NextDueAt:  nextDueAt,
	}, nil
}

func (s *Store) AnswerReview(ctx context.Context, userID string, reviewID int64, rawRating string, now time.Time) (*model.ReviewCard, error) {
	userID = normUser(userID)
	rating, err := review.ParseRating(rawRating)
	if err != nil {
		return nil, fmt.Errorf("%w: %s", ErrValidation, err.Error())
	}

	nowUTC := now.UTC()
	var (
		attemptID    int64
		intervalDays float64
		ease         float64
		reps         int
	)
	err = s.db.QueryRowContext(ctx,
		s.q(`SELECT r.attempt_id, r.interval_days, r.ease, r.repetitions
			FROM reviews r
			JOIN attempts a ON a.id = r.attempt_id
			WHERE r.id = ? AND a.user_id = ?`),
		reviewID, userID,
	).Scan(&attemptID, &intervalDays, &ease, &reps)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}

	res, err := review.Schedule(review.CardState{
		IntervalDays: intervalDays,
		Ease:         ease,
		Repetitions:  reps,
	}, rating, nowUTC)
	if err != nil {
		return nil, err
	}

	if _, err := s.db.ExecContext(ctx,
		s.q(`UPDATE reviews
		SET due_at = ?, interval_days = ?, ease = ?, repetitions = ?, last_result = ?, last_reviewed_at = ?
		WHERE id = ?`),
		res.DueAt, res.IntervalDays, res.Ease, res.Repetitions, string(rating), nowUTC, reviewID,
	); err != nil {
		return nil, err
	}

	attempt, err := s.GetAttempt(ctx, userID, attemptID)
	if err != nil {
		return nil, err
	}

	return &model.ReviewCard{
		ID:             reviewID,
		AttemptID:      attemptID,
		DueAt:          res.DueAt,
		IntervalDays:   res.IntervalDays,
		Ease:           res.Ease,
		Repetitions:    res.Repetitions,
		LastResult:     string(rating),
		LastReviewedAt: &nowUTC,
		ResolveBlind:   rating == review.RatingAgain || (res.Ease <= 2.3 && res.Repetitions == 0),
		NextIntervals:  computeNextIntervals(res.IntervalDays, res.Ease, res.Repetitions, nowUTC),
		Attempt:        *attempt,
	}, nil
}
