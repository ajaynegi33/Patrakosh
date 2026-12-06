package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/aws/aws-lambda-go/lambda"
	"github.com/aws/aws-lambda-go/lambdaurl"

	"patrakosh/backend/internal/auth"
	"patrakosh/backend/internal/config"
	"patrakosh/backend/internal/database"
	"patrakosh/backend/internal/httpapi"
	"patrakosh/backend/internal/motor"
	"patrakosh/backend/internal/storage"
)

func main() {
	migrateOnly := flag.Bool("migrate-only", false, "Apply pending database migrations and exit")
	flag.Parse()

	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))

	cfg, err := config.Load()
	if err != nil {
		logger.Error("failed to load configuration", "error", err)
		os.Exit(1)
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	pool, err := database.ConnectWithOptions(ctx, cfg.DatabaseURL, database.PoolOptions{
		MaxConns:       cfg.DBMaxConns,
		MinConns:       cfg.DBMinConns,
		SimpleProtocol: cfg.DBSimpleProtocol,
	})
	if err != nil {
		logger.Error("failed to connect to PostgreSQL", "error", err)
		os.Exit(1)
	}
	defer pool.Close()

	if *migrateOnly || !cfg.SkipMigrations {
		appliedMigrations, err := database.RunMigrations(ctx, pool)
		if err != nil {
			logger.Error("failed to run migrations", "error", err)
			os.Exit(1)
		}
		logger.Info("database ready", "applied_migrations", appliedMigrations)
	} else {
		logger.Info("database ready", "migrations", "skipped")
	}

	if *migrateOnly {
		return
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		pingCtx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
		defer cancel()

		w.Header().Set("Content-Type", "application/json")
		if err := pool.Ping(pingCtx); err != nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			_ = json.NewEncoder(w).Encode(map[string]string{
				"status":   "degraded",
				"database": "disconnected",
			})
			return
		}

		_ = json.NewEncoder(w).Encode(map[string]string{
			"status":   "ok",
			"service":  "patrakosh-api",
			"database": "connected",
		})
	})

	authStore := auth.NewStore(pool)
	httpapi.SetTrustedProxyHeader(cfg.TrustedProxyHeader)

	passwordHasher := auth.NewPasswordHasher()
	authRateLimiter := httpapi.NewIPRateLimiter(10, 15*time.Minute)
	authHandler := httpapi.NewAuthHandler(authStore, passwordHasher, cfg.SessionTTL, authRateLimiter, logger)
	authHandler.RegisterRoutes(mux)

	motorStore := motor.NewStore(pool)
	motorHandler := httpapi.NewMotorHandler(motorStore, authStore, authStore, logger)
	motorHandler.RegisterRoutes(mux)

	importExportHandler := httpapi.NewImportExportHandler(motorStore, authStore, authStore, logger)
	importExportHandler.RegisterRoutes(mux)

	var r2Client storage.ObjectStorage
	var uploadTokenSigner *storage.UploadTokenSigner
	if cfg.R2.IsConfigured() {
		client, r2Err := storage.NewR2Client(cfg.R2.AccountID, cfg.R2.BucketName, cfg.R2.AccessKeyID, cfg.R2.SecretAccessKey)
		if r2Err != nil {
			logger.Error("failed to initialize Cloudflare R2 client", "error", r2Err)
			os.Exit(1)
		}
		r2Client = client
		uploadTokenSigner = storage.NewUploadTokenSigner(cfg.R2.SecretAccessKey)
		logger.Info("cloudflare r2 private vault enabled", "bucket", cfg.R2.BucketName)
	} else {
		logger.Warn("cloudflare r2 credentials not set; document upload and download endpoints will return 503")
	}

	documentStore := storage.NewDocumentStore(pool)
	documentHandler := httpapi.NewDocumentHandler(documentStore, r2Client, uploadTokenSigner, authStore, authStore, logger)
	documentHandler.RegisterRoutes(mux)

	corsMiddleware := httpapi.NewCORSMiddlewareWithOptions(cfg.AllowedOrigins, cfg.AppEnvironment == "development")
	rootHandler := httpapi.SecurityHeadersMiddleware(corsMiddleware(mux))

	if cfg.IsLambda {
		stop()
		logger.Info("patrakosh api starting in aws lambda function url mode", "env", cfg.AppEnvironment)
		lambdaurl.Start(
			rootHandler,
			lambda.WithEnableSIGTERM(func() {
				logger.Info("aws lambda sigterm received; closing database pool")
				pool.Close()
			}),
		)
		return
	}

	server := &http.Server{
		Addr:              fmt.Sprintf(":%d", cfg.ServerPort),
		Handler:           rootHandler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	go func() {
		logger.Info("patrakosh api listening", "port", cfg.ServerPort, "env", cfg.AppEnvironment)
		if serveErr := server.ListenAndServe(); serveErr != nil && !errors.Is(serveErr, http.ErrServerClosed) {
			logger.Error("http server stopped unexpectedly", "error", serveErr)
			stop()
		}
	}()

	<-ctx.Done()
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := server.Shutdown(shutdownCtx); err != nil {
		logger.Error("graceful shutdown failed", "error", err)
	}
	logger.Info("patrakosh api stopped cleanly")
}
