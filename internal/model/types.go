package model

import "time"

// MistakeTaxonomy is the fixed list of mistake categories from the project spec.
var MistakeTaxonomy = []string{
	"Misread constraints or problem statement",
	"Wrong pattern or approach",
	"Missed edge case",
	"Implementation bug",
	"Wrong complexity estimate",
	"Gave up too early",
	"Knowledge gap (didn't know the technique)",
}

// ValidOutcomes are the allowed values for attempts.outcome.
var ValidOutcomes = map[string]bool{
	"solo":         true,
	"hint":         true,
	"saw_solution": true,
	"gave_up":      true,
}

// ValidDifficulties are common normalized difficulty labels.
var ValidDifficulties = map[string]bool{
	"Easy":   true,
	"Medium": true,
	"Hard":   true,
}

func IsValidMistakeType(mt string) bool {
	if mt == "" {
		return true
	}
	for _, v := range MistakeTaxonomy {
		if v == mt {
			return true
		}
	}
	return false
}

type Problem struct {
	ID         int64     `json:"id"`
	Platform   string    `json:"platform"`
	Title      string    `json:"title"`
	URL        string    `json:"url"`
	Difficulty string    `json:"difficulty"`
	CreatedAt  time.Time `json:"created_at"`
}

type StuckEvent struct {
	ID        int64  `json:"id"`
	AttemptID int64  `json:"attempt_id"`
	AtSec     int    `json:"at_sec"`
	Note      string `json:"note"`
}

type Attempt struct {
	ID           int64        `json:"id"`
	ProblemID    int64        `json:"problem_id"`
	Problem      Problem      `json:"problem"`
	StartedAt    time.Time    `json:"started_at"`
	DurationSec  *int         `json:"duration_sec"`
	Outcome      string       `json:"outcome"`
	FirstInstinct string      `json:"first_instinct"`
	StuckReason  string       `json:"stuck_reason"`
	Click        string       `json:"click"`
	MistakeType  string       `json:"mistake_type"`
	Confidence   *int         `json:"confidence"`
	FailedCode   string       `json:"failed_code"`
	FinalCode    string       `json:"final_code"`
	Notes        string       `json:"notes"`
	Patterns     []string     `json:"patterns"`
	StuckEvents  []StuckEvent `json:"stuck_events"`
}

type StuckEventInput struct {
	AtSec int    `json:"at_sec"`
	Note  string `json:"note"`
}

type CreateAttemptInput struct {
	Platform      string            `json:"platform"`
	Title         string            `json:"title"`
	URL           string            `json:"url"`
	Difficulty    string            `json:"difficulty"`
	StartedAt     *time.Time        `json:"started_at"`
	DurationSec   *int              `json:"duration_sec"`
	Outcome       string            `json:"outcome"`
	FirstInstinct string            `json:"first_instinct"`
	StuckReason   string            `json:"stuck_reason"`
	Click         string            `json:"click"`
	MistakeType   string            `json:"mistake_type"`
	Confidence    *int              `json:"confidence"`
	FailedCode    string            `json:"failed_code"`
	FinalCode     string            `json:"final_code"`
	Notes         string            `json:"notes"`
	Patterns      []string          `json:"patterns"`
	StuckEvents   []StuckEventInput `json:"stuck_events"`
}

type UpdateAttemptInput struct {
	Platform      *string  `json:"platform"`
	Title         *string  `json:"title"`
	URL           *string  `json:"url"`
	Difficulty    *string  `json:"difficulty"`
	DurationSec   *int     `json:"duration_sec"`
	Outcome       *string  `json:"outcome"`
	FirstInstinct *string  `json:"first_instinct"`
	StuckReason   *string  `json:"stuck_reason"`
	Click         *string  `json:"click"`
	MistakeType   *string  `json:"mistake_type"`
	Confidence    *int     `json:"confidence"`
	FailedCode    *string  `json:"failed_code"`
	FinalCode     *string  `json:"final_code"`
	Notes         *string  `json:"notes"`
	Patterns      []string `json:"patterns"`
}

type AttemptFilter struct {
	Query       string
	Pattern     string
	MistakeType string
	Outcome     string
	Difficulty  string
	Limit       int
	Offset      int
}

type ParsedMeta struct {
	Platform      string   `json:"platform"`
	Title         string   `json:"title"`
	URL           string   `json:"url"`
	Difficulty    string   `json:"difficulty"`
	SuggestedTags []string `json:"suggested_tags"`
}

type ReviewIntervals struct {
	AgainDays float64 `json:"again_days"`
	HardDays  float64 `json:"hard_days"`
	GoodDays  float64 `json:"good_days"`
	EasyDays  float64 `json:"easy_days"`
}

type ReviewCard struct {
	ID                     int64           `json:"id"`
	AttemptID              int64           `json:"attempt_id"`
	DueAt                  time.Time       `json:"due_at"`
	IntervalDays           float64         `json:"interval_days"`
	Ease                   float64         `json:"ease"`
	Repetitions            int             `json:"repetitions"`
	LastResult             string          `json:"last_result"`
	LastReviewedAt         *time.Time      `json:"last_reviewed_at"`
	ResolveBlind           bool            `json:"resolve_blind"`
	NextIntervals          ReviewIntervals `json:"next_intervals"`
	Attempt                Attempt         `json:"attempt"`
}

type DueReviewsResponse struct {
	Cards      []ReviewCard `json:"cards"`
	DueCount   int          `json:"due_count"`
	TotalCards int          `json:"total_cards"`
	NextDueAt  *time.Time   `json:"next_due_at"`
}

type ReviewAnswerInput struct {
	Rating string `json:"rating"`
}

