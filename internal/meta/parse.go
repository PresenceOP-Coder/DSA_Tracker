package meta

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"dsa-tracker/internal/model"
)

var slugSuffixRe = regexp.MustCompile(`-(\d+)$`)

// ParseURL extracts platform, title, and (when possible via remote lookup) difficulty/tags from a problem URL.
func ParseURL(ctx context.Context, rawURL string, fetchRemote bool) model.ParsedMeta {
	rawURL = strings.TrimSpace(rawURL)
	out := model.ParsedMeta{
		URL:           rawURL,
		SuggestedTags: []string{},
	}
	if rawURL == "" {
		return out
	}
	if !strings.HasPrefix(rawURL, "http://") && !strings.HasPrefix(rawURL, "https://") {
		rawURL = "https://" + rawURL
		out.URL = rawURL
	}

	u, err := url.Parse(rawURL)
	if err != nil || u.Host == "" {
		return out
	}

	host := strings.ToLower(strings.TrimPrefix(u.Host, "www."))
	segments := splitPath(u.Path)

	switch {
	case strings.Contains(host, "leetcode.com") || strings.Contains(host, "leetcode.cn"):
		out.Platform = "LeetCode"
		if slug := extractAfter(segments, "problems"); slug != "" {
			out.Title = titleFromSlug(slug)
			out.URL = "https://" + host + "/problems/" + slug + "/"
			if fetchRemote {
				enrichLeetCode(ctx, slug, &out)
			}
		}
	case strings.Contains(host, "neetcode.io"):
		out.Platform = "NeetCode"
		if slug := extractAfter(segments, "problems"); slug != "" {
			out.Title = titleFromSlug(slug)
		}
	case strings.Contains(host, "codeforces.com"):
		out.Platform = "Codeforces"
		if len(segments) >= 4 && segments[0] == "problemset" && segments[1] == "problem" {
			out.Title = "Codeforces " + segments[2] + strings.ToUpper(segments[3])
		} else if len(segments) >= 4 && segments[0] == "contest" && segments[2] == "problem" {
			out.Title = "Codeforces " + segments[1] + strings.ToUpper(segments[3])
		}
	case strings.Contains(host, "atcoder.jp"):
		out.Platform = "AtCoder"
		if task := extractAfter(segments, "tasks"); task != "" {
			out.Title = strings.ToUpper(strings.ReplaceAll(task, "_", " "))
		}
	case strings.Contains(host, "hackerrank.com"):
		out.Platform = "HackerRank"
		if slug := extractAfter(segments, "challenges"); slug != "" {
			out.Title = titleFromSlug(slug)
		}
	case strings.Contains(host, "geeksforgeeks.org"):
		out.Platform = "GeeksforGeeks"
		if slug := extractAfter(segments, "problems"); slug != "" {
			slug = slugSuffixRe.ReplaceAllString(slug, "")
			out.Title = titleFromSlug(slug)
		}
	case strings.Contains(host, "cses.fi"):
		out.Platform = "CSES"
		if id := extractAfter(segments, "task"); id != "" {
			out.Title = "CSES #" + id
		}
	default:
		out.Platform = titleFromSlug(strings.Split(host, ".")[0])
		if len(segments) > 0 {
			out.Title = titleFromSlug(segments[len(segments)-1])
		}
	}

	return out
}

func splitPath(p string) []string {
	parts := strings.Split(strings.Trim(p, "/"), "/")
	out := make([]string, 0, len(parts))
	for _, s := range parts {
		if s != "" {
			out = append(out, s)
		}
	}
	return out
}

func extractAfter(segments []string, marker string) string {
	for i := 0; i < len(segments)-1; i++ {
		if strings.EqualFold(segments[i], marker) {
			return segments[i+1]
		}
	}
	return ""
}

func titleFromSlug(slug string) string {
	words := strings.FieldsFunc(slug, func(r rune) bool {
		return r == '-' || r == '_'
	})
	smallWords := map[string]bool{
		"a": true, "an": true, "the": true, "and": true, "or": true,
		"of": true, "in": true, "on": true, "to": true, "with": true,
	}
	for i, w := range words {
		lw := strings.ToLower(w)
		if i > 0 && smallWords[lw] {
			words[i] = lw
			continue
		}
		if len(lw) > 0 {
			words[i] = strings.ToUpper(lw[:1]) + lw[1:]
		}
	}
	return strings.Join(words, " ")
}

func enrichLeetCode(ctx context.Context, slug string, out *model.ParsedMeta) {
	reqCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()

	payload := map[string]any{
		"query": `query questionData($titleSlug: String!) {
			question(titleSlug: $titleSlug) {
				questionFrontendId
				title
				difficulty
				topicTags { name }
			}
		}`,
		"variables": map[string]string{"titleSlug": slug},
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return
	}

	req, err := http.NewRequestWithContext(reqCtx, http.MethodPost, "https://leetcode.com/graphql", bytes.NewReader(body))
	if err != nil {
		return
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Referer", "https://leetcode.com")

	resp, err := http.DefaultClient.Do(req)
	if err != nil || resp.StatusCode != http.StatusOK {
		if resp != nil {
			resp.Body.Close()
		}
		return
	}
	defer resp.Body.Close()

	var parsed struct {
		Data struct {
			Question *struct {
				QuestionFrontendID string `json:"questionFrontendId"`
				Title              string `json:"title"`
				Difficulty         string `json:"difficulty"`
				TopicTags          []struct {
					Name string `json:"name"`
				} `json:"topicTags"`
			} `json:"question"`
		} `json:"data"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil || parsed.Data.Question == nil {
		return
	}

	q := parsed.Data.Question
	if q.Title != "" {
		if q.QuestionFrontendID != "" {
			out.Title = q.QuestionFrontendID + ". " + q.Title
		} else {
			out.Title = q.Title
		}
	}
	if q.Difficulty != "" {
		out.Difficulty = q.Difficulty
	}
	for _, t := range q.TopicTags {
		if t.Name != "" {
			out.SuggestedTags = append(out.SuggestedTags, t.Name)
		}
	}
}
