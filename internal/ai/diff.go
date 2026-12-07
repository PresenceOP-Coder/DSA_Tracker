package ai

import (
	"fmt"
	"strings"
)

// ComputeLineDiff produces a compact unified-style diff between failed and final code.
func ComputeLineDiff(failedCode, finalCode string) string {
	if strings.TrimSpace(failedCode) == "" && strings.TrimSpace(finalCode) == "" {
		return ""
	}
	if strings.TrimSpace(failedCode) == "" {
		return "(no failed code provided)"
	}
	if strings.TrimSpace(finalCode) == "" {
		return "(no final code provided)"
	}

	a := strings.Split(strings.ReplaceAll(failedCode, "\r\n", "\n"), "\n")
	b := strings.Split(strings.ReplaceAll(finalCode, "\r\n", "\n"), "\n")
	m, n := len(a), len(b)

	// Guard against huge inputs.
	if m*n > 200000 {
		return fmt.Sprintf("(code too large for inline diff: failed=%d lines, final=%d lines)", m, n)
	}

	dp := make([][]int, m+1)
	for i := range dp {
		dp[i] = make([]int, n+1)
	}
	for i := m - 1; i >= 0; i-- {
		for j := n - 1; j >= 0; j-- {
			if a[i] == b[j] {
				dp[i][j] = 1 + dp[i+1][j+1]
			} else if dp[i+1][j] >= dp[i][j+1] {
				dp[i][j] = dp[i+1][j]
			} else {
				dp[i][j] = dp[i][j+1]
			}
		}
	}

	var out strings.Builder
	i, j := 0, 0
	for i < m && j < n {
		switch {
		case a[i] == b[j]:
			out.WriteString("  " + a[i] + "\n")
			i++
			j++
		case dp[i+1][j] >= dp[i][j+1]:
			out.WriteString("- " + a[i] + "\n")
			i++
		default:
			out.WriteString("+ " + b[j] + "\n")
			j++
		}
	}
	for i < m {
		out.WriteString("- " + a[i] + "\n")
		i++
	}
	for j < n {
		out.WriteString("+ " + b[j] + "\n")
		j++
	}
	return strings.TrimRight(out.String(), "\n")
}
