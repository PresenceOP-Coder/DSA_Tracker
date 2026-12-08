package db

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"dsa-tracker/internal/ai"
	"dsa-tracker/internal/model"
)

var (
	ErrNotFound   = errors.New("not found")
	ErrValidation = errors.New("validation error")
)

type Store struct {
	db      *sql.DB
	dialect Dialect
}

func NewStore(db *sql.DB) *Store {
	return &Store{db: db, dialect: DialectSQLite}
}

func NewStoreWithDialect(db *sql.DB, dialect Dialect) *Store {
	if dialect == "" {
		dialect = DialectSQLite
	}
	return &Store{db: db, dialect: dialect}
}

func nullString(s string) sql.NullString {
	trimmed := strings.TrimSpace(s)
	if trimmed == "" {
		return sql.NullString{}
	}
	return sql.NullString{String: trimmed, Valid: true}
}

func nullInt(v *int) sql.NullInt64 {
	if v == nil {
		return sql.NullInt64{}
	}
	return sql.NullInt64{Int64: int64(*v), Valid: true}
}

func validateCreateInput(in *model.CreateAttemptInput) error {
	in.Title = strings.TrimSpace(in.Title)
	in.Platform = strings.TrimSpace(in.Platform)
	in.URL = strings.TrimSpace(in.URL)
	in.Difficulty = strings.TrimSpace(in.Difficulty)
	in.Outcome = strings.TrimSpace(in.Outcome)
	in.Click = strings.TrimSpace(in.Click)
	in.MistakeType = strings.TrimSpace(in.MistakeType)

	if in.Title == "" {
		return fmt.Errorf("%w: title is required", ErrValidation)
	}
	if !model.ValidOutcomes[in.Outcome] {
		return fmt.Errorf("%w: invalid outcome %q", ErrValidation, in.Outcome)
	}
	if in.Click == "" {
		return fmt.Errorf("%w: click (key insight) is required", ErrValidation)
	}
	if !model.IsValidMistakeType(in.MistakeType) {
		return fmt.Errorf("%w: invalid mistake_type %q", ErrValidation, in.MistakeType)
	}
	if in.Confidence != nil && (*in.Confidence < 1 || *in.Confidence > 5) {
		return fmt.Errorf("%w: confidence must be between 1 and 5", ErrValidation)
	}
	if in.DurationSec != nil && *in.DurationSec < 0 {
		return fmt.Errorf("%w: duration_sec must be non-negative", ErrValidation)
	}
	return nil
}

func (s *Store) upsertProblemTx(ctx context.Context, tx *sql.Tx, userID, platform, title, url, difficulty string, now time.Time) (int64, error) {
	if url != "" {
		var id int64
		var curPlatform, curDifficulty sql.NullString
		err := tx.QueryRowContext(ctx,
			s.q(`SELECT id, platform, difficulty FROM problems WHERE user_id = ? AND url = ?`),
			userID, url,
		).Scan(&id, &curPlatform, &curDifficulty)
		if err == nil {
			if (!curPlatform.Valid || curPlatform.String == "") && platform != "" {
				if _, err := tx.ExecContext(ctx, s.q(`UPDATE problems SET platform = ? WHERE id = ? AND user_id = ?`), platform, id, userID); err != nil {
					return 0, err
				}
			}
			if (!curDifficulty.Valid || curDifficulty.String == "") && difficulty != "" {
				if _, err := tx.ExecContext(ctx, s.q(`UPDATE problems SET difficulty = ? WHERE id = ? AND user_id = ?`), difficulty, id, userID); err != nil {
					return 0, err
				}
			}
			return id, nil
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return 0, err
		}
	} else {
		var id int64
		err := tx.QueryRowContext(ctx,
			s.q(`SELECT id FROM problems WHERE user_id = ? AND url IS NULL AND LOWER(title) = LOWER(?) AND LOWER(COALESCE(platform, '')) = LOWER(?)`),
			userID, title, platform,
		).Scan(&id)
		if err == nil {
			return id, nil
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return 0, err
		}
	}

	var id int64
	err := tx.QueryRowContext(ctx,
		s.q(`INSERT INTO problems (user_id, platform, title, url, difficulty, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`),
		userID, nullString(platform), title, nullString(url), nullString(difficulty), now.UTC(),
	).Scan(&id)
	if err != nil {
		return 0, err
	}
	return id, nil
}

func (s *Store) replacePatternsTx(ctx context.Context, tx *sql.Tx, userID string, attemptID int64, rawPatterns []string) error {
	if _, err := tx.ExecContext(ctx, s.q(`DELETE FROM attempt_patterns WHERE attempt_id = ?`), attemptID); err != nil {
		return err
	}
	seen := make(map[string]bool)
	for _, raw := range rawPatterns {
		name := strings.TrimSpace(raw)
		if name == "" {
			continue
		}
		key := strings.ToLower(name)
		if seen[key] {
			continue
		}
		seen[key] = true

		var patternID int64
		err := tx.QueryRowContext(ctx, s.q(`SELECT id FROM patterns WHERE user_id = ? AND LOWER(name) = LOWER(?)`), userID, name).Scan(&patternID)
		if errors.Is(err, sql.ErrNoRows) {
			err = tx.QueryRowContext(ctx, s.q(`INSERT INTO patterns (user_id, name) VALUES (?, ?) RETURNING id`), userID, name).Scan(&patternID)
			if err != nil {
				return err
			}
		} else if err != nil {
			return err
		}

		if _, err := tx.ExecContext(ctx,
			s.q(`INSERT INTO attempt_patterns (attempt_id, pattern_id) VALUES (?, ?) ON CONFLICT (attempt_id, pattern_id) DO NOTHING`),
			attemptID, patternID,
		); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) CreateAttempt(ctx context.Context, userID string, in model.CreateAttemptInput) (*model.Attempt, error) {
	userID = normUser(userID)
	if err := validateCreateInput(&in); err != nil {
		return nil, err
	}

	now := time.Now().UTC()
	startedAt := now
	if in.StartedAt != nil && !in.StartedAt.IsZero() {
		startedAt = in.StartedAt.UTC()
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	problemID, err := s.upsertProblemTx(ctx, tx, userID, in.Platform, in.Title, in.URL, in.Difficulty, now)
	if err != nil {
		return nil, err
	}

	var attemptID int64
	err = tx.QueryRowContext(ctx,
		s.q(`INSERT INTO attempts (
			user_id, problem_id, started_at, duration_sec, outcome,
			first_instinct, stuck_reason, click, mistake_type,
			confidence, failed_code, final_code, notes, hint_level
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`),
		userID,
		problemID,
		startedAt,
		nullInt(in.DurationSec),
		in.Outcome,
		nullString(in.FirstInstinct),
		nullString(in.StuckReason),
		in.Click,
		nullString(in.MistakeType),
		nullInt(in.Confidence),
		nullString(in.FailedCode),
		nullString(in.FinalCode),
		nullString(in.Notes),
		in.HintLevel,
	).Scan(&attemptID)
	if err != nil {
		return nil, err
	}

	for _, ev := range in.StuckEvents {
		atSec := ev.AtSec
		if atSec < 0 {
			atSec = 0
		}
		if _, err := tx.ExecContext(ctx,
			s.q(`INSERT INTO stuck_events (attempt_id, at_sec, note) VALUES (?, ?, ?)`),
			attemptID, atSec, nullString(ev.Note),
		); err != nil {
			return nil, err
		}
	}

	if err := s.replacePatternsTx(ctx, tx, userID, attemptID, in.Patterns); err != nil {
		return nil, err
	}

	// Create initial SM-2 review card due 1 day after logging.
	dueAt := now.Add(24 * time.Hour)
	if _, err := tx.ExecContext(ctx,
		s.q(`INSERT INTO reviews (attempt_id, due_at, interval_days, ease, repetitions) VALUES (?, ?, 0, 2.5, 0)`),
		attemptID, dueAt,
	); err != nil {
		return nil, err
	}

	vec := ai.EncodeVector(ai.EmbedText(in.Click, in.StuckReason, in.FirstInstinct))
	if _, err := tx.ExecContext(ctx,
		s.q(`INSERT INTO embeddings (attempt_id, vector) VALUES (?, ?) ON CONFLICT (attempt_id) DO UPDATE SET vector = excluded.vector`),
		attemptID, vec,
	); err != nil {
		return nil, err
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}

	return s.GetAttempt(ctx, userID, attemptID)
}

func scanAttemptRow(scanner interface{ Scan(...any) error }) (model.Attempt, error) {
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

	err := scanner.Scan(
		&a.ID, &a.ProblemID, &a.StartedAt, &durSec, &a.Outcome,
		&instinct, &stuckReason, &a.Click, &mistakeType, &confidence,
		&failedCode, &finalCode, &notes, &a.HintLevel,
		&a.Problem.ID, &pPlatform, &a.Problem.Title, &pURL, &pDifficulty, &a.Problem.CreatedAt,
	)
	if err != nil {
		return a, err
	}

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
	return a, nil
}

func (s *Store) hydrateAttempts(ctx context.Context, attempts []model.Attempt) error {
	if len(attempts) == 0 {
		return nil
	}

	idxByID := make(map[int64]int, len(attempts))
	placeholders := make([]string, len(attempts))
	args := make([]any, len(attempts))
	for i, a := range attempts {
		idxByID[a.ID] = i
		placeholders[i] = "?"
		args[i] = a.ID
	}
	inClause := strings.Join(placeholders, ",")

	pRows, err := s.db.QueryContext(ctx,
		s.q(fmt.Sprintf(`SELECT ap.attempt_id, pat.name
			FROM attempt_patterns ap
			JOIN patterns pat ON pat.id = ap.pattern_id
			WHERE ap.attempt_id IN (%s)
			ORDER BY pat.name ASC`, inClause)),
		args...,
	)
	if err != nil {
		return err
	}
	defer pRows.Close()
	for pRows.Next() {
		var aid int64
		var name string
		if err := pRows.Scan(&aid, &name); err != nil {
			return err
		}
		if idx, ok := idxByID[aid]; ok {
			attempts[idx].Patterns = append(attempts[idx].Patterns, name)
		}
	}
	if err := pRows.Err(); err != nil {
		return err
	}

	sRows, err := s.db.QueryContext(ctx,
		s.q(fmt.Sprintf(`SELECT id, attempt_id, at_sec, COALESCE(note, '')
			FROM stuck_events
			WHERE attempt_id IN (%s)
			ORDER BY at_sec ASC, id ASC`, inClause)),
		args...,
	)
	if err != nil {
		return err
	}
	defer sRows.Close()
	for sRows.Next() {
		var ev model.StuckEvent
		if err := sRows.Scan(&ev.ID, &ev.AttemptID, &ev.AtSec, &ev.Note); err != nil {
			return err
		}
		if idx, ok := idxByID[ev.AttemptID]; ok {
			attempts[idx].StuckEvents = append(attempts[idx].StuckEvents, ev)
		}
	}
	if err := sRows.Err(); err != nil {
		return err
	}

	aRows, err := s.db.QueryContext(ctx,
		s.q(fmt.Sprintf(`SELECT id, attempt_id, kind, result_json, model, user_verdict, created_at
			FROM ai_analyses
			WHERE attempt_id IN (%s)
			ORDER BY created_at DESC, id DESC`, inClause)),
		args...,
	)
	if err != nil {
		return err
	}
	defer aRows.Close()
	for aRows.Next() {
		an, err := scanAnalysisRow(aRows)
		if err != nil {
			return err
		}
		if an.AttemptID != nil {
			if idx, ok := idxByID[*an.AttemptID]; ok {
				attempts[idx].Analyses = append(attempts[idx].Analyses, an)
			}
		}
	}
	return aRows.Err()
}

func (s *Store) GetAttempt(ctx context.Context, userID string, id int64) (*model.Attempt, error) {
	userID = normUser(userID)
	row := s.db.QueryRowContext(ctx,
		s.q(`SELECT a.id, a.problem_id, a.started_at, a.duration_sec, a.outcome,
			a.first_instinct, a.stuck_reason, a.click, a.mistake_type, a.confidence,
			a.failed_code, a.final_code, a.notes, a.hint_level,
			p.id, p.platform, p.title, p.url, p.difficulty, p.created_at
		FROM attempts a
		JOIN problems p ON p.id = a.problem_id
		WHERE a.id = ? AND a.user_id = ?`), id, userID,
	)
	a, err := scanAttemptRow(row)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}

	list := []model.Attempt{a}
	if err := s.hydrateAttempts(ctx, list); err != nil {
		return nil, err
	}
	return &list[0], nil
}

func (s *Store) ListAttempts(ctx context.Context, userID string, f model.AttemptFilter) ([]model.Attempt, error) {
	userID = normUser(userID)
	where := []string{"a.user_id = ?"}
	args := []any{userID}

	if q := strings.TrimSpace(f.Query); q != "" {
		like := "%" + q + "%"
		where = append(where, `(
			LOWER(p.title) LIKE LOWER(?) OR
			LOWER(COALESCE(p.platform, '')) LIKE LOWER(?) OR
			LOWER(COALESCE(a.first_instinct, '')) LIKE LOWER(?) OR
			LOWER(COALESCE(a.stuck_reason, '')) LIKE LOWER(?) OR
			LOWER(a.click) LIKE LOWER(?) OR
			LOWER(COALESCE(a.notes, '')) LIKE LOWER(?) OR
			EXISTS (
				SELECT 1 FROM attempt_patterns ap2
				JOIN patterns pat2 ON pat2.id = ap2.pattern_id
				WHERE ap2.attempt_id = a.id AND LOWER(pat2.name) LIKE LOWER(?)
			)
		)`)
		args = append(args, like, like, like, like, like, like, like)
	}
	if pat := strings.TrimSpace(f.Pattern); pat != "" {
		where = append(where, `EXISTS (
			SELECT 1 FROM attempt_patterns ap
			JOIN patterns pat ON pat.id = ap.pattern_id
			WHERE ap.attempt_id = a.id AND LOWER(pat.name) = LOWER(?)
		)`)
		args = append(args, pat)
	}
	if mt := strings.TrimSpace(f.MistakeType); mt != "" {
		where = append(where, `a.mistake_type = ?`)
		args = append(args, mt)
	}
	if out := strings.TrimSpace(f.Outcome); out != "" {
		where = append(where, `a.outcome = ?`)
		args = append(args, out)
	}
	if diff := strings.TrimSpace(f.Difficulty); diff != "" {
		where = append(where, `LOWER(COALESCE(p.difficulty, '')) = LOWER(?)`)
		args = append(args, diff)
	}

	query := `SELECT a.id, a.problem_id, a.started_at, a.duration_sec, a.outcome,
		a.first_instinct, a.stuck_reason, a.click, a.mistake_type, a.confidence,
		a.failed_code, a.final_code, a.notes, a.hint_level,
		p.id, p.platform, p.title, p.url, p.difficulty, p.created_at
	FROM attempts a
	JOIN problems p ON p.id = a.problem_id
	WHERE ` + strings.Join(where, " AND ") + `
	ORDER BY a.started_at DESC, a.id DESC`

	limit := f.Limit
	if limit <= 0 || limit > 500 {
		limit = 200
	}
	query += fmt.Sprintf(" LIMIT %d", limit)
	if f.Offset > 0 {
		query += fmt.Sprintf(" OFFSET %d", f.Offset)
	}

	rows, err := s.db.QueryContext(ctx, s.q(query), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	attempts := []model.Attempt{}
	for rows.Next() {
		a, err := scanAttemptRow(rows)
		if err != nil {
			return nil, err
		}
		attempts = append(attempts, a)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	if err := s.hydrateAttempts(ctx, attempts); err != nil {
		return nil, err
	}
	return attempts, nil
}

func (s *Store) UpdateAttempt(ctx context.Context, userID string, id int64, in model.UpdateAttemptInput) (*model.Attempt, error) {
	userID = normUser(userID)
	existing, err := s.GetAttempt(ctx, userID, id)
	if err != nil {
		return nil, err
	}

	if in.Outcome != nil {
		v := strings.TrimSpace(*in.Outcome)
		if !model.ValidOutcomes[v] {
			return nil, fmt.Errorf("%w: invalid outcome %q", ErrValidation, v)
		}
		existing.Outcome = v
	}
	if in.Click != nil {
		v := strings.TrimSpace(*in.Click)
		if v == "" {
			return nil, fmt.Errorf("%w: click cannot be empty", ErrValidation)
		}
		existing.Click = v
	}
	if in.MistakeType != nil {
		v := strings.TrimSpace(*in.MistakeType)
		if !model.IsValidMistakeType(v) {
			return nil, fmt.Errorf("%w: invalid mistake_type %q", ErrValidation, v)
		}
		existing.MistakeType = v
	}
	if in.Confidence != nil {
		if *in.Confidence < 1 || *in.Confidence > 5 {
			return nil, fmt.Errorf("%w: confidence must be between 1 and 5", ErrValidation)
		}
		existing.Confidence = in.Confidence
	}
	if in.DurationSec != nil {
		if *in.DurationSec < 0 {
			return nil, fmt.Errorf("%w: duration_sec must be non-negative", ErrValidation)
		}
		existing.DurationSec = in.DurationSec
	}
	if in.FirstInstinct != nil {
		existing.FirstInstinct = *in.FirstInstinct
	}
	if in.StuckReason != nil {
		existing.StuckReason = *in.StuckReason
	}
	if in.FailedCode != nil {
		existing.FailedCode = *in.FailedCode
	}
	if in.FinalCode != nil {
		existing.FinalCode = *in.FinalCode
	}
	if in.Notes != nil {
		existing.Notes = *in.Notes
	}
	if in.HintLevel != nil && *in.HintLevel >= 0 {
		existing.HintLevel = *in.HintLevel
	}

	if in.Title != nil {
		t := strings.TrimSpace(*in.Title)
		if t == "" {
			return nil, fmt.Errorf("%w: title cannot be empty", ErrValidation)
		}
		existing.Problem.Title = t
	}
	if in.Platform != nil {
		existing.Problem.Platform = strings.TrimSpace(*in.Platform)
	}
	if in.Difficulty != nil {
		existing.Problem.Difficulty = strings.TrimSpace(*in.Difficulty)
	}
	if in.URL != nil {
		existing.Problem.URL = strings.TrimSpace(*in.URL)
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	if _, err := tx.ExecContext(ctx,
		s.q(`UPDATE problems SET platform = ?, title = ?, url = ?, difficulty = ? WHERE id = ? AND user_id = ?`),
		nullString(existing.Problem.Platform),
		existing.Problem.Title,
		nullString(existing.Problem.URL),
		nullString(existing.Problem.Difficulty),
		existing.ProblemID,
		userID,
	); err != nil {
		return nil, err
	}

	if _, err := tx.ExecContext(ctx,
		s.q(`UPDATE attempts SET
			duration_sec = ?, outcome = ?, first_instinct = ?, stuck_reason = ?,
			click = ?, mistake_type = ?, confidence = ?, failed_code = ?, final_code = ?, notes = ?, hint_level = ?
		WHERE id = ? AND user_id = ?`),
		nullInt(existing.DurationSec),
		existing.Outcome,
		nullString(existing.FirstInstinct),
		nullString(existing.StuckReason),
		existing.Click,
		nullString(existing.MistakeType),
		nullInt(existing.Confidence),
		nullString(existing.FailedCode),
		nullString(existing.FinalCode),
		nullString(existing.Notes),
		existing.HintLevel,
		id,
		userID,
	); err != nil {
		return nil, err
	}

	if in.Patterns != nil {
		if err := s.replacePatternsTx(ctx, tx, userID, id, in.Patterns); err != nil {
			return nil, err
		}
	}

	vec := ai.EncodeVector(ai.EmbedText(existing.Click, existing.StuckReason, existing.FirstInstinct))
	if _, err := tx.ExecContext(ctx,
		s.q(`INSERT INTO embeddings (attempt_id, vector) VALUES (?, ?) ON CONFLICT (attempt_id) DO UPDATE SET vector = excluded.vector`),
		id, vec,
	); err != nil {
		return nil, err
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}

	return s.GetAttempt(ctx, userID, id)
}

func (s *Store) AddStuckEvent(ctx context.Context, userID string, attemptID int64, in model.StuckEventInput) (*model.StuckEvent, error) {
	userID = normUser(userID)
	var exists int
	if err := s.db.QueryRowContext(ctx, s.q(`SELECT 1 FROM attempts WHERE id = ? AND user_id = ?`), attemptID, userID).Scan(&exists); errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	} else if err != nil {
		return nil, err
	}

	atSec := in.AtSec
	if atSec < 0 {
		atSec = 0
	}
	var id int64
	err := s.db.QueryRowContext(ctx,
		s.q(`INSERT INTO stuck_events (attempt_id, at_sec, note) VALUES (?, ?, ?) RETURNING id`),
		attemptID, atSec, nullString(in.Note),
	).Scan(&id)
	if err != nil {
		return nil, err
	}
	return &model.StuckEvent{
		ID:        id,
		AttemptID: attemptID,
		AtSec:     atSec,
		Note:      strings.TrimSpace(in.Note),
	}, nil
}

func (s *Store) DeleteAttempt(ctx context.Context, userID string, id int64) error {
	userID = normUser(userID)
	res, err := s.db.ExecContext(ctx, s.q(`DELETE FROM attempts WHERE id = ? AND user_id = ?`), id, userID)
	if err != nil {
		return err
	}
	rows, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if rows == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) ListPatterns(ctx context.Context, userID string) ([]string, error) {
	userID = normUser(userID)
	rows, err := s.db.QueryContext(ctx,
		s.q(`SELECT p.name
		FROM patterns p
		LEFT JOIN attempt_patterns ap ON ap.pattern_id = p.id
		WHERE p.user_id = ?
		GROUP BY p.id, p.name
		ORDER BY COUNT(ap.attempt_id) DESC, p.name ASC`),
		userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []string{}
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			return nil, err
		}
		out = append(out, name)
	}
	return out, rows.Err()
}

func (s *Store) ListActiveUsers(ctx context.Context) ([]string, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT DISTINCT user_id FROM attempts`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var users []string
	for rows.Next() {
		var u string
		if err := rows.Scan(&u); err != nil {
			return nil, err
		}
		users = append(users, u)
	}
	return users, rows.Err()
}
