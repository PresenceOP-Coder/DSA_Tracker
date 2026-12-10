package main

import (
	"context"
	"embed"
	"errors"
	"flag"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"dsa-tracker/internal/ai"
	"dsa-tracker/internal/api"
	"dsa-tracker/internal/auth"
	"dsa-tracker/internal/db"
)

//go:embed all:web/dist
var embeddedWeb embed.FS

func loadDotEnv(path string) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return
	}
	for _, line := range strings.Split(string(raw), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		k, v, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		key := strings.TrimSpace(k)
		val := strings.Trim(strings.TrimSpace(v), `"'`)
		if key != "" && os.Getenv(key) == "" {
			_ = os.Setenv(key, val)
		}
	}
}

func main() {
	loadDotEnv(".env")

	defaultDB := os.Getenv("DSA_DB_PATH")
	if defaultDB == "" {
		defaultDB = "data/journal.db"
	}
	defaultAddr := os.Getenv("DSA_ADDR")
	if defaultAddr == "" {
		if port := os.Getenv("PORT"); port != "" {
			defaultAddr = "0.0.0.0:" + port
		} else {
			defaultAddr = "127.0.0.1:8080"
		}
	}

	dbPath := flag.String("db", defaultDB, "path to SQLite database file (ignored if DATABASE_URL is set)")
	addr := flag.String("addr", defaultAddr, "HTTP listen address")
	flag.Parse()

	databaseURL := os.Getenv("DATABASE_URL")
	conn, dialect, err := db.OpenAuto(databaseURL, *dbPath)
	if err != nil {
		log.Fatalf("failed to open database: %v", err)
	}
	defer conn.Close()

	staticFS, err := fs.Sub(embeddedWeb, "web/dist")
	if err != nil {
		log.Fatalf("failed to load embedded frontend: %v", err)
	}

	store := db.NewStoreWithDialect(conn, dialect)
	verifier := auth.NewSupabaseVerifierFromEnv()
	analyzer := ai.NewClaudeClientFromEnv()

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	quotaCfg := db.DefaultAIQuotaFromEnv()
	resolver := func(rCtx context.Context, userID string) (ai.Analyzer, bool) {
		if cfg, err := store.GetUserAISettings(rCtx, userID); err == nil {
			if client, err := ai.NewProviderClient(cfg.Provider, cfg.APIKey, cfg.Model); err == nil && client.Enabled() {
				return client, true
			}
		}
		return analyzer, false
	}

	worker := ai.NewWorker(analyzer, store, 64, quotaCfg.AnalyzeDailyLimit, resolver)
	defer worker.Close()

	if analyzer.Enabled() {
		if !verifier.Enabled() || os.Getenv("DSA_AI_WEEKLY_ENABLED") == "true" {
			ai.StartWeeklyScheduler(ctx, analyzer, store)
		}
		log.Printf("Server AI enabled (model: %s, daily limits analyze=%d hint=%d report=%d)",
			analyzer.ModelName(), quotaCfg.AnalyzeDailyLimit, quotaCfg.HintDailyLimit, quotaCfg.ReportDailyLimit)
	} else {
		log.Printf("Server AI key not set (users can add their own API key in Settings)")
	}

	if verifier.Enabled() {
		log.Printf("Supabase auth enabled")
	} else {
		log.Printf("Auth disabled (single local user mode; set SUPABASE_URL + SUPABASE_ANON_KEY / SUPABASE_JWT_SECRET to enable)")
	}

	srv := api.NewServerFull(store, staticFS, analyzer, worker, verifier)

	httpSrv := &http.Server{
		Addr:              *addr,
		Handler:           srv.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		<-ctx.Done()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = httpSrv.Shutdown(shutdownCtx)
	}()

	if *addr == "127.0.0.1:8080" {
		if l6, err6 := net.Listen("tcp6", "[::1]:8080"); err6 == nil {
			go func() {
				if err := httpSrv.Serve(l6); err != nil && !errors.Is(err, http.ErrServerClosed) {
					log.Printf("ipv6 loopback listener stopped: %v", err)
				}
			}()
		}
	}

	log.Printf("DSA Mistake Journal listening on http://%s (db dialect: %s)", *addr, dialect)
	if err := httpSrv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatalf("server error: %v", err)
	}
}
