package db

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
)

var ErrQuotaExceeded = errors.New("daily AI quota exceeded")

type AIQuotaConfig struct {
	AnalyzeDailyLimit int
	HintDailyLimit    int
	ReportDailyLimit  int
}

func DefaultAIQuotaFromEnv() AIQuotaConfig {
	parseLimit := func(envKey string, fallback int) int {
		raw := strings.TrimSpace(os.Getenv(envKey))
		if raw == "" {
			return fallback
		}
		v, err := strconv.Atoi(raw)
		if err != nil || v < 0 {
			return fallback
		}
		return v
	}
	return AIQuotaConfig{
		AnalyzeDailyLimit: parseLimit("AI_DAILY_ANALYZE_LIMIT", 15),
		HintDailyLimit:    parseLimit("AI_DAILY_HINT_LIMIT", 20),
		ReportDailyLimit:  parseLimit("AI_DAILY_REPORT_LIMIT", 2),
	}
}

// ConsumeAIQuota atomically checks and increments a user's daily counter for kind ('analyze'|'hint'|'report').
func (s *Store) ConsumeAIQuota(ctx context.Context, userID, kind string, dailyLimit int, now time.Time) error {
	userID = normUser(userID)
	if dailyLimit <= 0 {
		return fmt.Errorf("%w: %s is disabled (daily limit = 0)", ErrQuotaExceeded, kind)
	}
	day := now.UTC().Format("2006-01-02")

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	if _, err := tx.ExecContext(ctx,
		s.q(`INSERT INTO ai_usage_daily (user_id, day, kind, count) VALUES (?, ?, ?, 0) ON CONFLICT (user_id, day, kind) DO NOTHING`),
		userID, day, kind,
	); err != nil {
		return err
	}

	res, err := tx.ExecContext(ctx,
		s.q(`UPDATE ai_usage_daily SET count = count + 1 WHERE user_id = ? AND day = ? AND kind = ? AND count < ?`),
		userID, day, kind, dailyLimit,
	)
	if err != nil {
		return err
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return fmt.Errorf("%w: reached daily limit of %d %s calls", ErrQuotaExceeded, dailyLimit, kind)
	}

	return tx.Commit()
}

func (s *Store) GetAIUsageToday(ctx context.Context, userID string, now time.Time) (map[string]int, error) {
	userID = normUser(userID)
	day := now.UTC().Format("2006-01-02")
	rows, err := s.db.QueryContext(ctx,
		s.q(`SELECT kind, count FROM ai_usage_daily WHERE user_id = ? AND day = ?`),
		userID, day,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	usage := map[string]int{"analyze": 0, "hint": 0, "report": 0}
	for rows.Next() {
		var kind string
		var cnt int
		if err := rows.Scan(&kind, &cnt); err != nil {
			return nil, err
		}
		usage[kind] = cnt
	}
	return usage, rows.Err()
}
