package db

import (
	"fmt"
	"strings"
)

const DefaultLocalUserID = "local"

func normUser(userID string) string {
	trimmed := strings.TrimSpace(userID)
	if trimmed == "" {
		return DefaultLocalUserID
	}
	return trimmed
}

// q rewrites '?' bind placeholders into '$1, $2, ...' when using PostgreSQL.
func (s *Store) q(query string) string {
	if s.dialect != DialectPostgres {
		return query
	}
	var b strings.Builder
	b.Grow(len(query) + 16)
	idx := 1
	for i := 0; i < len(query); i++ {
		if query[i] == '?' {
			fmt.Fprintf(&b, "$%d", idx)
			idx++
		} else {
			b.WriteByte(query[i])
		}
	}
	return b.String()
}

func (s *Store) monthExpr(col string) string {
	if s.dialect == DialectPostgres {
		return fmt.Sprintf("to_char(%s AT TIME ZONE 'UTC', 'YYYY-MM')", col)
	}
	return fmt.Sprintf("COALESCE(strftime('%%Y-%%m', %s), substr(%s, 1, 7))", col, col)
}
