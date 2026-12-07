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
	HintLevel    int          `json:"hint_level"`
	Patterns     []string     `json:"patterns"`
	StuckEvents  []StuckEvent `json:"stuck_events"`
	Analyses     []AIAnalysis `json:"analyses"`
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
	HintLevel     int               `json:"hint_level"`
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
	HintLevel     *int     `json:"hint_level"`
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

type InsightsSummary struct {
	TotalAttempts            int      `json:"total_attempts"`
	TotalProblems            int      `json:"total_problems"`
	SoloCount                int      `json:"solo_count"`
	HintCount                int      `json:"hint_count"`
	SawSolutionCount         int      `json:"saw_solution_count"`
	GaveUpCount              int      `json:"gave_up_count"`
	SoloRate                 float64  `json:"solo_rate"`
	AvgDurationSec           *float64 `json:"avg_duration_sec"`
	AvgFirstStuckSec         *float64 `json:"avg_first_stuck_sec"`
	AvgDurationWhenStuckSec  *float64 `json:"avg_duration_when_stuck_sec"`
}

type MistakeStat struct {
	MistakeType string  `json:"mistake_type"`
	Count       int     `json:"count"`
	Percentage  float64 `json:"percentage"`
}

type MonthlyMistakeStat struct {
	Month       string `json:"month"`
	MistakeType string `json:"mistake_type"`
	Count       int    `json:"count"`
}

type PatternStat struct {
	Pattern          string   `json:"pattern"`
	Total            int      `json:"total"`
	SoloCount        int      `json:"solo_count"`
	HintCount        int      `json:"hint_count"`
	SawSolutionCount int      `json:"saw_solution_count"`
	GaveUpCount      int      `json:"gave_up_count"`
	SoloRate         float64  `json:"solo_rate"`
	AvgDurationSec   *float64 `json:"avg_duration_sec"`
	ReviewTotal      int      `json:"review_total"`
	ReviewFailCount  int      `json:"review_fail_count"`
	ReviewFailRate   float64  `json:"review_fail_rate"`
}

type StruggleProblem struct {
	ProblemID       int64  `json:"problem_id"`
	Title           string `json:"title"`
	Platform        string `json:"platform"`
	Difficulty      string `json:"difficulty"`
	URL             string `json:"url"`
	TotalAttempts   int    `json:"total_attempts"`
	NonSoloAttempts int    `json:"non_solo_attempts"`
	LatestMistake   string `json:"latest_mistake"`
}

type MiscalibratedAttempt struct {
	AttemptID    int64     `json:"attempt_id"`
	ProblemTitle string    `json:"problem_title"`
	Outcome      string    `json:"outcome"`
	Confidence   int       `json:"confidence"`
	MistakeType  string    `json:"mistake_type"`
	Click        string    `json:"click"`
	StartedAt    time.Time `json:"started_at"`
}

type AttemptSnippet struct {
	AttemptID    int64     `json:"attempt_id"`
	ProblemTitle string    `json:"problem_title"`
	Click        string    `json:"click"`
	StartedAt    time.Time `json:"started_at"`
}

type SameMistakeCluster struct {
	MistakeType string           `json:"mistake_type"`
	Pattern     string           `json:"pattern"`
	Count       int              `json:"count"`
	Examples    []AttemptSnippet `json:"examples"`
}

type InsightsReport struct {
	Summary                InsightsSummary        `json:"summary"`
	Mistakes               []MistakeStat          `json:"mistakes"`
	MistakesByMonth        []MonthlyMistakeStat   `json:"mistakes_by_month"`
	Patterns               []PatternStat          `json:"patterns"`
	RepeatStruggleProblems []StruggleProblem      `json:"repeat_struggle_problems"`
	Miscalibrated          []MiscalibratedAttempt `json:"miscalibrated"`
	SameMistakeAgain       []SameMistakeCluster   `json:"same_mistake_again"`
}

var ValidBugClasses = []string{
	"off_by_one",
	"wrong_init",
	"mutation_during_iteration",
	"missed_edge_case",
	"wrong_data_structure",
	"logic_error",
	"none",
}

type ClickQuality struct {
	Specific bool   `json:"specific"`
	Feedback string `json:"feedback"`
}

type AttemptAnalysisResult struct {
	SuggestedMistakeType string       `json:"suggested_mistake_type"`
	RootCause            string       `json:"root_cause"`
	BugClass             string       `json:"bug_class"`
	ClickQuality         ClickQuality `json:"click_quality"`
	FailingInput         *string      `json:"failing_input"`
	Confidence           float64      `json:"confidence"`
	PromptVersion        string       `json:"prompt_version,omitempty"`
}

type AnalysisVerdict struct {
	Status         string    `json:"status"` // "confirmed" | "overridden"
	MistakeType    string    `json:"mistake_type,omitempty"`
	BugClass       string    `json:"bug_class,omitempty"`
	Note           string    `json:"note,omitempty"`
	ApplyToAttempt bool      `json:"apply_to_attempt,omitempty"`
	DecidedAt      time.Time `json:"decided_at"`
}

type AIAnalysis struct {
	ID          int64                  `json:"id"`
	AttemptID   *int64                 `json:"attempt_id"`
	Kind        string                 `json:"kind"`
	Result      AttemptAnalysisResult  `json:"result"`
	Model       string                 `json:"model"`
	UserVerdict *AnalysisVerdict       `json:"user_verdict"`
	CreatedAt   time.Time              `json:"created_at"`
}

type SimilarAttempt struct {
	AttemptID    int64     `json:"attempt_id"`
	ProblemTitle string    `json:"problem_title"`
	Outcome      string    `json:"outcome"`
	MistakeType  string    `json:"mistake_type"`
	Click        string    `json:"click"`
	StuckReason  string    `json:"stuck_reason"`
	Patterns     []string  `json:"patterns"`
	Score        float64   `json:"score"`
	Reasons      []string  `json:"reasons"`
	StartedAt    time.Time `json:"started_at"`
}

type SimilarSearchInput struct {
	Click         string   `json:"click"`
	StuckReason   string   `json:"stuck_reason"`
	FirstInstinct string   `json:"first_instinct"`
	MistakeType   string   `json:"mistake_type"`
	Patterns      []string `json:"patterns"`
	ExcludeID     int64    `json:"exclude_id"`
}

type ReportExampleAttempt struct {
	ID    int64  `json:"id"`
	Title string `json:"title"`
}

type ReportRecurringMistake struct {
	MistakeType     string                 `json:"mistake_type"`
	Explanation     string                 `json:"explanation"`
	ExampleAttempts []ReportExampleAttempt `json:"example_attempts"`
}

type ReportWeakPattern struct {
	Pattern   string `json:"pattern"`
	Diagnosis string `json:"diagnosis"`
}

type ReportPracticeSuggestion struct {
	FocusArea string `json:"focus_area"`
	Action    string `json:"action"`
	Goal      string `json:"goal"`
}

type AggregateReportResult struct {
	Summary                 string                     `json:"summary"`
	TopRecurringMistakes    []ReportRecurringMistake   `json:"top_recurring_mistakes"`
	WeakPatterns            []ReportWeakPattern        `json:"weak_patterns"`
	PracticeRecommendations []ReportPracticeSuggestion `json:"practice_recommendations"`
	PromptVersion           string                     `json:"prompt_version,omitempty"`
}

type AggregateReport struct {
	ID        int64                 `json:"id"`
	Kind      string                `json:"kind"`
	Result    AggregateReportResult `json:"result"`
	Model     string                `json:"model"`
	CreatedAt time.Time             `json:"created_at"`
}

type HintRequest struct {
	Title         string   `json:"title"`
	URL           string   `json:"url"`
	Difficulty    string   `json:"difficulty"`
	FirstInstinct string   `json:"first_instinct"`
	StuckReason   string   `json:"stuck_reason"`
	Level         int      `json:"level"`
	PreviousHints []string `json:"previous_hints"`
}

type HintResponse struct {
	Level int    `json:"level"`
	Label string `json:"label"`
	Hint  string `json:"hint"`
	Model string `json:"model"`
}

