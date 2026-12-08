package db

import (
	"database/sql"
	_ "embed"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	_ "github.com/jackc/pgx/v5/stdlib"
	_ "modernc.org/sqlite"
)

//go:embed schema.sql
var sqliteSchemaSQL string

//go:embed schema_pg.sql
var postgresSchemaSQL string

type Dialect string

const (
	DialectSQLite   Dialect = "sqlite"
	DialectPostgres Dialect = "postgres"
)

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

	if _, err := conn.Exec(sqliteSchemaSQL); err != nil {
		conn.Close()
		return nil, fmt.Errorf("apply schema: %w", err)
	}

	if err := ensureSQLiteMigrations(conn); err != nil {
		conn.Close()
		return nil, fmt.Errorf("run migrations: %w", err)
	}

	return conn, nil
}

// OpenPostgres opens a PostgreSQL connection using pgx stdlib and applies the Postgres schema.
func OpenPostgres(dsn string) (*sql.DB, error) {
	conn, err := sql.Open("pgx", dsn)
	if err != nil {
		return nil, fmt.Errorf("open postgres: %w", err)
	}
	conn.SetMaxOpenConns(10)
	conn.SetMaxIdleConns(5)

	if err := conn.Ping(); err != nil {
		conn.Close()
		return nil, fmt.Errorf("ping postgres: %w", err)
	}

	if _, err := conn.Exec(postgresSchemaSQL); err != nil {
		conn.Close()
		return nil, fmt.Errorf("apply postgres schema: %w", err)
	}

	return conn, nil
}

// OpenAuto selects PostgreSQL when databaseURL is non-empty, otherwise SQLite at sqlitePath.
func OpenAuto(databaseURL, sqlitePath string) (*sql.DB, Dialect, error) {
	if strings.TrimSpace(databaseURL) != "" {
		conn, err := OpenPostgres(strings.TrimSpace(databaseURL))
		if err != nil {
			return nil, "", err
		}
		return conn, DialectPostgres, nil
	}
	conn, err := Open(sqlitePath)
	if err != nil {
		return nil, "", err
	}
	return conn, DialectSQLite, nil
}

func ensureSQLiteMigrations(conn *sql.DB) error {
	addCol := func(table, col, def string) error {
		var exists int
		err := conn.QueryRow(
			fmt.Sprintf(`SELECT COUNT(*) FROM pragma_table_info('%s') WHERE name = ?`, table),
			col,
		).Scan(&exists)
		if err != nil {
			return err
		}
		if exists == 0 {
			if _, err := conn.Exec(fmt.Sprintf(`ALTER TABLE %s ADD COLUMN %s %s`, table, col, def)); err != nil {
				return err
			}
		}
		return nil
	}

	if err := addCol("attempts", "hint_level", "INTEGER NOT NULL DEFAULT 0"); err != nil {
		return err
	}
	for _, tbl := range []string{"problems", "attempts", "patterns", "ai_analyses"} {
		if err := addCol(tbl, "user_id", "TEXT NOT NULL DEFAULT 'local'"); err != nil {
			return err
		}
	}
	if _, err := conn.Exec(`CREATE TABLE IF NOT EXISTS ai_usage_daily (
		user_id TEXT NOT NULL,
		day TEXT NOT NULL,
		kind TEXT NOT NULL,
		count INTEGER NOT NULL DEFAULT 0,
		PRIMARY KEY (user_id, day, kind)
	)`); err != nil {
		return err
	}
	if _, err := conn.Exec(`CREATE TABLE IF NOT EXISTS user_ai_settings (
		user_id TEXT PRIMARY KEY,
		provider TEXT NOT NULL,
		api_key_enc BLOB NOT NULL,
		masked_key TEXT NOT NULL,
		model TEXT,
		updated_at DATETIME NOT NULL
	)`); err != nil {
		return err
	}
	return nil
}
