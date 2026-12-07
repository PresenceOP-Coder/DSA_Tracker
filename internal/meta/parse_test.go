package meta

import (
	"context"
	"testing"
)

func TestParseURL(t *testing.T) {
	ctx := context.Background()

	tests := []struct {
		name     string
		url      string
		platform string
		title    string
	}{
		{
			name:     "leetcode problem",
			url:      "https://leetcode.com/problems/longest-substring-without-repeating-characters/description/",
			platform: "LeetCode",
			title:    "Longest Substring Without Repeating Characters",
		},
		{
			name:     "codeforces problemset",
			url:      "https://codeforces.com/problemset/problem/1950/E",
			platform: "Codeforces",
			title:    "Codeforces 1950E",
		},
		{
			name:     "neetcode",
			url:      "https://neetcode.io/problems/two-integer-sum",
			platform: "NeetCode",
			title:    "Two Integer Sum",
		},
		{
			name:     "cses",
			url:      "https://cses.fi/problemset/task/1634",
			platform: "CSES",
			title:    "CSES #1634",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := ParseURL(ctx, tc.url, false)
			if got.Platform != tc.platform {
				t.Fatalf("platform: got %q, want %q", got.Platform, tc.platform)
			}
			if got.Title != tc.title {
				t.Fatalf("title: got %q, want %q", got.Title, tc.title)
			}
		})
	}
}
