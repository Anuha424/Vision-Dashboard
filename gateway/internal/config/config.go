package config

import (
	"fmt"
	"os"
	"strconv"
	"time"
)

type Config struct {
	HTTPAddr           string
	MLServiceAddr      string
	UploadDir          string
	WebDir             string
	PatchesFile        string
	MaxUploadBytes     int64
	RequestTimeout     time.Duration
	AnalysisTimeout    time.Duration
	ShutdownTimeout    time.Duration
	DefaultConfidence  float32
	SampleEveryNFrames int32
}

func Load() (Config, error) {
	maxBytes, err := getInt64Env("MAX_UPLOAD_BYTES", 50*1024*1024)
	if err != nil {
		return Config{}, err
	}
	reqSec, err := getInt64Env("HTTP_TIMEOUT_SECONDS", 30)
	if err != nil {
		return Config{}, err
	}
	analysisSec, err := getInt64Env("ANALYSIS_TIMEOUT_SECONDS", 300)
	if err != nil {
		return Config{}, err
	}
	shutdownSec, err := getInt64Env("SHUTDOWN_TIMEOUT_SECONDS", 10)
	if err != nil {
		return Config{}, err
	}
	sampleEvery, err := getInt64Env("SAMPLE_EVERY_N_FRAMES", 5)
	if err != nil {
		return Config{}, err
	}
	conf, err := getFloat32Env("DEFAULT_CONFIDENCE", 0.35)
	if err != nil {
		return Config{}, err
	}

	return Config{
		HTTPAddr:           getEnv("HTTP_ADDR", ":8080"),
		MLServiceAddr:      getEnv("ML_GRPC_ADDR", "ml:50051"),
		UploadDir:          getEnv("UPLOAD_DIR", "/data/uploads"),
		WebDir:             getEnv("WEB_DIR", "/app/web"),
		PatchesFile:        getEnv("PATCHES_FILE", "/app/PATCHS.TXT"),
		MaxUploadBytes:     maxBytes,
		RequestTimeout:     time.Duration(reqSec) * time.Second,
		AnalysisTimeout:    time.Duration(analysisSec) * time.Second,
		ShutdownTimeout:    time.Duration(shutdownSec) * time.Second,
		DefaultConfidence:  conf,
		SampleEveryNFrames: int32(sampleEvery),
	}, nil
}

func getEnv(key, fallback string) string {
	val := os.Getenv(key)
	if val == "" {
		return fallback
	}
	return val
}

func getInt64Env(key string, fallback int64) (int64, error) {
	raw := os.Getenv(key)
	if raw == "" {
		return fallback, nil
	}
	val, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || val <= 0 {
		return 0, fmt.Errorf("invalid integer for %s: %q", key, raw)
	}
	return val, nil
}

func getFloat32Env(key string, fallback float32) (float32, error) {
	raw := os.Getenv(key)
	if raw == "" {
		return fallback, nil
	}
	val, err := strconv.ParseFloat(raw, 32)
	if err != nil || val < 0 || val > 1 {
		return 0, fmt.Errorf("invalid float for %s: %q", key, raw)
	}
	return float32(val), nil
}
