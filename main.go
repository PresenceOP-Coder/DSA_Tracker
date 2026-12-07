package main

import (
	"context"
	"embed"
	"flag"
	"io/fs"
	"log"
	"net/http"
	"os"
	"time"

	"dsa-tracker/internal/ai"
	"dsa-tracker/internal/api"
	"dsa-tracker/internal/db"
)

//go:embed all:web/dist
var embeddedWeb embed.FS

func main() {
	defaultDB := os.Getenv("DSA_DB_PATH")
	if defaultDB == "" {
		defaultDB = "data/journal.db"
	}
	defaultAddr := os.Getenv("DSA_ADDR")
	if defaultAddr == "" {
		defaultAddr = "127.0.0.1:8080"
	}

	dbPath := flag.String("db", defaultDB, "path to SQLite database file")
	addr := flag.String("addr", defaultAddr, "HTTP listen address")
	flag.Parse()

	conn, err := db.Open(*dbPath)
	if err != nil {
		log.Fatalf("failed to open database: %v", err)
	}
	defer conn.Close()

	staticFS, err := fs.Sub(embeddedWeb, "web/dist")
	if err != nil {
		log.Fatalf("failed to load embedded frontend: %v", err)
	}

	store := db.NewStore(conn)
	analyzer := ai.NewClaudeClientFromEnv()
	var worker *ai.Worker
	if analyzer.Enabled() {
		worker = ai.NewWorker(analyzer, store, 64)
		defer worker.Close()
		schedCtx, cancelSched := context.WithCancel(context.Background())
		defer cancelSched()
		ai.StartWeeklyScheduler(schedCtx, analyzer, store)
		log.Printf("AI analysis worker & weekly report scheduler enabled (model: %s)", analyzer.ModelName())
	} else {
		log.Printf("AI analysis disabled (set ANTHROPIC_API_KEY to enable)")
	}

	srv := api.NewServerWithAI(store, staticFS, analyzer, worker)

	httpSrv := &http.Server{
		Addr:              *addr,
		Handler:           srv.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
	}

	log.Printf("DSA Mistake Journal listening on http://%s (db: %s)", *addr, *dbPath)
	if err := httpSrv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		log.Fatalf("server error: %v", err)
	}
}
