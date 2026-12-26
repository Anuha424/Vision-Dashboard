package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"

	"vision-gateway/internal/config"
	"vision-gateway/internal/handler"
	"vision-gateway/internal/mlclient"
	"vision-gateway/internal/service"
	"vision-gateway/internal/storage"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("config error: %v", err)
	}

	store, err := storage.NewLocalStorage(cfg.UploadDir, cfg.MaxUploadBytes)
	if err != nil {
		log.Fatalf("storage error: %v", err)
	}

	mlClient, err := mlclient.New(cfg.MLServiceAddr)
	if err != nil {
		log.Fatalf("grpc client error: %v", err)
	}
	defer func() { _ = mlClient.Close() }()

	analyzer := service.NewAnalyzerService(mlClient, cfg.DefaultConfidence, cfg.SampleEveryNFrames)
	h := handler.New(store, analyzer, cfg.WebDir, cfg.AnalysisTimeout, cfg.MaxUploadBytes)
	h.SetPatchesFile(cfg.PatchesFile)

	server := &http.Server{
		Addr:              cfg.HTTPAddr,
		Handler:           h.Routes(),
		ReadHeaderTimeout: cfg.RequestTimeout,
	}

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)

	go func() {
		log.Printf("gateway listening on %s", cfg.HTTPAddr)
		if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("server error: %v", err)
		}
	}()

	<-stop
	ctx, cancel := context.WithTimeout(context.Background(), cfg.ShutdownTimeout)
	defer cancel()
	if err := server.Shutdown(ctx); err != nil {
		log.Printf("shutdown error: %v", err)
	}
}
