package db

import (
	"database/sql"
	_ "embed"
	"fmt"
	"os"
	"path/filepath"

	_ "modernc.org/sqlite"
)

//go:embed schema.sql
var schemaSQL string

// Open opens a SQLite database at path, configures pragmas, and ensures the schema exists.
func Open(path string) (*sql.DB, error) {
	if path != ":memory:" {
		dir := filepath.Dir(path)
		if dir != "" && dir != "." {
			if err := os.MkdirAll(dir, 0o755); err != nil {
				return nil, fmt.Errorf("create db dir: %w", err)
			}
		}
	}

	conn, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, fmt.Errorf("open sqlite: %w", err)
	}

	// Single connection avoids SQLITE_BUSY under concurrent HTTP requests.
	conn.SetMaxOpenConns(1)

	pragmas := []string{
		"PRAGMA foreign_keys = ON;",
		"PRAGMA busy_timeout = 5000;",
	}
	if path != ":memory:" {
		pragmas = append([]string{"PRAGMA journal_mode = WAL;"}, pragmas...)
	}
	for _, p := range pragmas {
		if _, err := conn.Exec(p); err != nil {
			conn.Close()
			return nil, fmt.Errorf("exec %q: %w", p, err)
		}
	}

	if _, err := conn.Exec(schemaSQL); err != nil {
		conn.Close()
		return nil, fmt.Errorf("apply schema: %w", err)
	}

	if err := ensureMigrations(conn); err != nil {
		conn.Close()
		return nil, fmt.Errorf("run migrations: %w", err)
	}

	return conn, nil
}

func ensureMigrations(conn *sql.DB) error {
	var hasHintLevel int
	err := conn.QueryRow(
		`SELECT COUNT(*) FROM pragma_table_info('attempts') WHERE name = 'hint_level'`,
	).Scan(&hasHintLevel)
	if err != nil {
		return err
	}
	if hasHintLevel == 0 {
		if _, err := conn.Exec(`ALTER TABLE attempts ADD COLUMN hint_level INTEGER NOT NULL DEFAULT 0`); err != nil {
			return err
		}
	}
	return nil
}
