package db

import (
	"context"
	"database/sql"
	"fmt"
	"math"

	"dsa-tracker/internal/model"
)

func round2(v float64) float64 {
	return math.Round(v*100) / 100
}

func nullFloatPtr(v sql.NullFloat64) *float64 {
	if !v.Valid {
		return nil
	}
	r := round2(v.Float64)
	return &r
}

func (s *Store) GetInsights(ctx context.Context, userID string) (*model.InsightsReport, error) {
	userID = normUser(userID)
	report := &model.InsightsReport{
		Mistakes:               []model.MistakeStat{},
		MistakesByMonth:        []model.MonthlyMistakeStat{},
		Patterns:               []model.PatternStat{},
		RepeatStruggleProblems: []model.StruggleProblem{},
		Miscalibrated:          []model.MiscalibratedAttempt{},
		SameMistakeAgain:       []model.SameMistakeCluster{},
	}

	// 1. Summary metrics + stuck timing comparison.
	var avgDur, avgFirstStuck, avgStuckTotal sql.NullFloat64
	err := s.db.QueryRowContext(ctx, s.q(`
		SELECT
			COUNT(*) AS total_attempts,
			COUNT(DISTINCT problem_id) AS total_problems,
			COALESCE(SUM(CASE WHEN outcome = 'solo' THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN outcome = 'hint' THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN outcome = 'saw_solution' THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN outcome = 'gave_up' THEN 1 ELSE 0 END), 0),
			AVG(duration_sec)
		FROM attempts
		WHERE user_id = ?
	`), userID).Scan(
		&report.Summary.TotalAttempts,
		&report.Summary.TotalProblems,
		&report.Summary.SoloCount,
		&report.Summary.HintCount,
		&report.Summary.SawSolutionCount,
		&report.Summary.GaveUpCount,
		&avgDur,
	)
	if err != nil {
		return nil, err
	}
	if report.Summary.TotalAttempts > 0 {
		report.Summary.SoloRate = round2(float64(report.Summary.SoloCount) / float64(report.Summary.TotalAttempts))
	}
	report.Summary.AvgDurationSec = nullFloatPtr(avgDur)

	err = s.db.QueryRowContext(ctx, s.q(`
		WITH first_stuck AS (
			SELECT se.attempt_id, MIN(se.at_sec) AS first_at, a.duration_sec
			FROM stuck_events se
			JOIN attempts a ON a.id = se.attempt_id
			WHERE a.user_id = ?
			GROUP BY se.attempt_id, a.duration_sec
		)
		SELECT AVG(first_at), AVG(duration_sec) FROM first_stuck
	`), userID).Scan(&avgFirstStuck, &avgStuckTotal)
	if err != nil {
		return nil, err
	}
	report.Summary.AvgFirstStuckSec = nullFloatPtr(avgFirstStuck)
	report.Summary.AvgDurationWhenStuckSec = nullFloatPtr(avgStuckTotal)

	// 2. Mistake types ranked by frequency.
	mRows, err := s.db.QueryContext(ctx, s.q(`
		SELECT mistake_type, COUNT(*) AS cnt
		FROM attempts
		WHERE user_id = ? AND COALESCE(mistake_type, '') != ''
		GROUP BY mistake_type
		ORDER BY cnt DESC, mistake_type ASC
	`), userID)
	if err != nil {
		return nil, err
	}
	defer mRows.Close()

	totalMistakes := 0
	for mRows.Next() {
		var ms model.MistakeStat
		if err := mRows.Scan(&ms.MistakeType, &ms.Count); err != nil {
			return nil, err
		}
		totalMistakes += ms.Count
		report.Mistakes = append(report.Mistakes, ms)
	}
	if err := mRows.Err(); err != nil {
		return nil, err
	}
	if totalMistakes > 0 {
		for i := range report.Mistakes {
			report.Mistakes[i].Percentage = round2(float64(report.Mistakes[i].Count) * 100 / float64(totalMistakes))
		}
	}

	// 3. Mistake types per month.
	monthSQL := fmt.Sprintf(`
		SELECT %s AS ym, mistake_type, COUNT(*) AS cnt
		FROM attempts
		WHERE user_id = ? AND COALESCE(mistake_type, '') != ''
		GROUP BY ym, mistake_type
		ORDER BY ym DESC, cnt DESC, mistake_type ASC
		LIMIT 60
	`, s.monthExpr("started_at"))
	mmRows, err := s.db.QueryContext(ctx, s.q(monthSQL), userID)
	if err != nil {
		return nil, err
	}
	defer mmRows.Close()
	for mmRows.Next() {
		var row model.MonthlyMistakeStat
		if err := mmRows.Scan(&row.Month, &row.MistakeType, &row.Count); err != nil {
			return nil, err
		}
		report.MistakesByMonth = append(report.MistakesByMonth, row)
	}
	if err := mmRows.Err(); err != nil {
		return nil, err
	}

	// 4. Per-pattern solve rate, duration, and review failure rate.
	pRows, err := s.db.QueryContext(ctx, s.q(`
		SELECT
			pat.name,
			COUNT(*) AS total,
			COALESCE(SUM(CASE WHEN a.outcome = 'solo' THEN 1 ELSE 0 END), 0) AS solo_cnt,
			COALESCE(SUM(CASE WHEN a.outcome = 'hint' THEN 1 ELSE 0 END), 0) AS hint_cnt,
			COALESCE(SUM(CASE WHEN a.outcome = 'saw_solution' THEN 1 ELSE 0 END), 0) AS sol_cnt,
			COALESCE(SUM(CASE WHEN a.outcome = 'gave_up' THEN 1 ELSE 0 END), 0) AS gave_cnt,
			AVG(a.duration_sec) AS avg_dur,
			COUNT(r.id) AS rev_total,
			COALESCE(SUM(CASE WHEN r.last_result = 'again' THEN 1 ELSE 0 END), 0) AS rev_fail
		FROM patterns pat
		JOIN attempt_patterns ap ON ap.pattern_id = pat.id
		JOIN attempts a ON a.id = ap.attempt_id
		LEFT JOIN reviews r ON r.attempt_id = a.id
		WHERE a.user_id = ?
		GROUP BY pat.id, pat.name
		ORDER BY (CAST(COALESCE(SUM(CASE WHEN a.outcome = 'solo' THEN 1 ELSE 0 END), 0) AS DOUBLE PRECISION) / COUNT(*)) ASC, total DESC, pat.name ASC
	`), userID)
	if err != nil {
		return nil, err
	}
	defer pRows.Close()
	for pRows.Next() {
		var ps model.PatternStat
		var pAvgDur sql.NullFloat64
		if err := pRows.Scan(
			&ps.Pattern, &ps.Total,
			&ps.SoloCount, &ps.HintCount, &ps.SawSolutionCount, &ps.GaveUpCount,
			&pAvgDur, &ps.ReviewTotal, &ps.ReviewFailCount,
		); err != nil {
			return nil, err
		}
		if ps.Total > 0 {
			ps.SoloRate = round2(float64(ps.SoloCount) / float64(ps.Total))
		}
		if ps.ReviewTotal > 0 {
			ps.ReviewFailRate = round2(float64(ps.ReviewFailCount) / float64(ps.ReviewTotal))
		}
		ps.AvgDurationSec = nullFloatPtr(pAvgDur)
		report.Patterns = append(report.Patterns, ps)
	}
	if err := pRows.Err(); err != nil {
		return nil, err
	}

	// 5. Problems that repeatedly needed hints, solutions, or gave up.
	spRows, err := s.db.QueryContext(ctx, s.q(`
		SELECT
			p.id, p.title, COALESCE(p.platform, ''), COALESCE(p.difficulty, ''), COALESCE(p.url, ''),
			COUNT(*) AS total_attempts,
			SUM(CASE WHEN a.outcome IN ('hint', 'saw_solution', 'gave_up') THEN 1 ELSE 0 END) AS non_solo,
			COALESCE((
				SELECT a2.mistake_type
				FROM attempts a2
				WHERE a2.problem_id = p.id AND a2.user_id = ? AND COALESCE(a2.mistake_type, '') != ''
				ORDER BY a2.started_at DESC, a2.id DESC
				LIMIT 1
			), '') AS latest_mistake
		FROM problems p
		JOIN attempts a ON a.problem_id = p.id
		WHERE a.user_id = ?
		GROUP BY p.id, p.title, p.platform, p.difficulty, p.url
		HAVING SUM(CASE WHEN a.outcome IN ('hint', 'saw_solution', 'gave_up') THEN 1 ELSE 0 END) >= 2
		ORDER BY non_solo DESC, total_attempts DESC, p.title ASC
		LIMIT 20
	`), userID, userID)
	if err != nil {
		return nil, err
	}
	defer spRows.Close()
	for spRows.Next() {
		var sp model.StruggleProblem
		if err := spRows.Scan(
			&sp.ProblemID, &sp.Title, &sp.Platform, &sp.Difficulty, &sp.URL,
			&sp.TotalAttempts, &sp.NonSoloAttempts, &sp.LatestMistake,
		); err != nil {
			return nil, err
		}
		report.RepeatStruggleProblems = append(report.RepeatStruggleProblems, sp)
	}
	if err := spRows.Err(); err != nil {
		return nil, err
	}

	// 6. High-confidence miscalibration (confidence >= 4 but outcome poor).
	mcRows, err := s.db.QueryContext(ctx, s.q(`
		SELECT a.id, p.title, a.outcome, a.confidence, COALESCE(a.mistake_type, ''), a.click, a.started_at
		FROM attempts a
		JOIN problems p ON p.id = a.problem_id
		WHERE a.user_id = ? AND a.confidence >= 4 AND a.outcome IN ('saw_solution', 'gave_up')
		ORDER BY a.started_at DESC, a.id DESC
		LIMIT 20
	`), userID)
	if err != nil {
		return nil, err
	}
	defer mcRows.Close()
	for mcRows.Next() {
		var mc model.MiscalibratedAttempt
		if err := mcRows.Scan(
			&mc.AttemptID, &mc.ProblemTitle, &mc.Outcome, &mc.Confidence,
			&mc.MistakeType, &mc.Click, &mc.StartedAt,
		); err != nil {
			return nil, err
		}
		report.Miscalibrated = append(report.Miscalibrated, mc)
	}
	if err := mcRows.Err(); err != nil {
		return nil, err
	}

	// 7. "Same mistake again" clusters: repeated (pattern, mistake_type) pairs.
	smRows, err := s.db.QueryContext(ctx, s.q(`
		SELECT a.mistake_type, pat.name, COUNT(DISTINCT a.id) AS cnt
		FROM attempts a
		JOIN attempt_patterns ap ON ap.attempt_id = a.id
		JOIN patterns pat ON pat.id = ap.pattern_id
		WHERE a.user_id = ? AND COALESCE(a.mistake_type, '') != ''
		GROUP BY a.mistake_type, pat.id, pat.name
		HAVING COUNT(DISTINCT a.id) >= 2
		ORDER BY cnt DESC, a.mistake_type ASC, pat.name ASC
		LIMIT 10
	`), userID)
	if err != nil {
		return nil, err
	}
	defer smRows.Close()
	for smRows.Next() {
		var cluster model.SameMistakeCluster
		if err := smRows.Scan(&cluster.MistakeType, &cluster.Pattern, &cluster.Count); err != nil {
			return nil, err
		}
		report.SameMistakeAgain = append(report.SameMistakeAgain, cluster)
	}
	if err := smRows.Err(); err != nil {
		return nil, err
	}

	// Hydrate up to 3 recent example attempts per cluster.
	for i := range report.SameMistakeAgain {
		c := &report.SameMistakeAgain[i]
		exRows, err := s.db.QueryContext(ctx, s.q(`
			SELECT a.id, p.title, a.click, a.started_at
			FROM attempts a
			JOIN problems p ON p.id = a.problem_id
			JOIN attempt_patterns ap ON ap.attempt_id = a.id
			JOIN patterns pat ON pat.id = ap.pattern_id
			WHERE a.user_id = ? AND a.mistake_type = ? AND pat.name = ?
			ORDER BY a.started_at DESC, a.id DESC
			LIMIT 3
		`), userID, c.MistakeType, c.Pattern)
		if err != nil {
			return nil, err
		}
		c.Examples = []model.AttemptSnippet{}
		for exRows.Next() {
			var ex model.AttemptSnippet
			if err := exRows.Scan(&ex.AttemptID, &ex.ProblemTitle, &ex.Click, &ex.StartedAt); err != nil {
				exRows.Close()
				return nil, err
			}
			c.Examples = append(c.Examples, ex)
		}
		if err := exRows.Err(); err != nil {
			exRows.Close()
			return nil, err
		}
		exRows.Close()
	}

	return report, nil
}
