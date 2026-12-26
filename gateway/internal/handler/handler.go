package handler

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"vision-gateway/internal/service"
	"vision-gateway/internal/storage"
)

type JobMeta struct {
	ID         string `json:"jobId"`
	FileID     string `json:"fileId"`
	FilePath   string `json:"-"`
	MimeType   string `json:"mimeType"`
	MediaType  string `json:"mediaType"`
	SizeBytes  int64  `json:"sizeBytes"`
	Confidence float32 `json:"confidence"`
}

type Handler struct {
	store           *storage.LocalStorage
	analyzer        *service.AnalyzerService
	webDir          string
	patchesFile     string
	analysisTimeout time.Duration
	maxUploadBytes  int64
	mu              sync.RWMutex
	jobs            map[string]JobMeta
}

func New(store *storage.LocalStorage, analyzer *service.AnalyzerService, webDir string, analysisTimeout time.Duration, maxUploadBytes int64) *Handler {
	return &Handler{
		store:           store,
		analyzer:        analyzer,
		webDir:          webDir,
		patchesFile:     "",
		analysisTimeout: analysisTimeout,
		maxUploadBytes:  maxUploadBytes,
		jobs:            make(map[string]JobMeta),
	}
}

func (h *Handler) SetPatchesFile(path string) {
	h.patchesFile = filepath.Clean(path)
}

func (h *Handler) Routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", h.handleHealth)
	mux.HandleFunc("GET /api/patches", h.handlePatches)
	mux.HandleFunc("POST /api/upload", h.handleUpload)
	mux.HandleFunc("GET /api/stream/{jobId}", h.handleStream)
	mux.HandleFunc("GET /api/media/{fileId}", h.handleMedia)
	if h.webDir != "" {
		fs := http.FileServer(http.Dir(h.webDir))
		mux.Handle("/", fs)
	}
	return securityHeaders(mux)
}

func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		next.ServeHTTP(w, r)
	})
}

func (h *Handler) handleHealth(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()

	mlHealth, err := h.analyzer.Health(ctx)
	if err != nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{
			"status":         "degraded",
			"gateway":        "ok",
			"mlStatus":       "unreachable",
			"maxUploadBytes": h.maxUploadBytes,
		})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"status":         "ok",
		"gateway":        "ok",
		"mlStatus":       mlHealth.Status,
		"modelName":      mlHealth.ModelName,
		"modelLoaded":    mlHealth.ModelLoaded,
		"maxUploadBytes": h.maxUploadBytes,
	})
}

func (h *Handler) handlePatches(w http.ResponseWriter, _ *http.Request) {
	if h.patchesFile == "" {
		http.Error(w, "PATCHS.TXT не найден", http.StatusNotFound)
		return
	}
	data, err := os.ReadFile(h.patchesFile)
	if err != nil {
		http.Error(w, "PATCHS.TXT не найден", http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

func (h *Handler) handleUpload(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, h.maxUploadBytes+1024*1024)
	if err := r.ParseMultipartForm(8 << 20); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "некорректный multipart-запрос или превышен лимит размера"})
		return
	}
	defer func() {
		if r.MultipartForm != nil {
			_ = r.MultipartForm.RemoveAll()
		}
	}()

	file, _, err := r.FormFile("file")
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "поле file обязательно"})
		return
	}
	defer func() { _ = file.Close() }()

	saved, err := h.store.Save(file)
	if err != nil {
		switch {
		case errors.Is(err, storage.ErrUnsupportedMIME):
			writeJSON(w, http.StatusUnsupportedMediaType, map[string]string{"error": "допустимы только JPEG, PNG, MP4 и WebM"})
		case errors.Is(err, storage.ErrFileTooLarge):
			writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "размер файла превышает установленный лимит"})
		default:
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "ошибка сохранения файла"})
		}
		return
	}

	var confidence float32 = 0.35
	if raw := r.FormValue("confidence"); raw != "" {
		if parsed, parseErr := strconv.ParseFloat(raw, 32); parseErr == nil && parsed > 0 && parsed <= 1 {
			confidence = float32(parsed)
		}
	}

	mediaType := "image"
	if strings.HasPrefix(saved.MimeType, "video/") {
		mediaType = "video"
	}

	jobID := strings.TrimSuffix(saved.ID, filepath.Ext(saved.ID))
	meta := JobMeta{
		ID:         jobID,
		FileID:     saved.ID,
		FilePath:   saved.Path,
		MimeType:   saved.MimeType,
		MediaType:  mediaType,
		SizeBytes:  saved.SizeBytes,
		Confidence: confidence,
	}

	h.mu.Lock()
	h.jobs[jobID] = meta
	h.mu.Unlock()

	writeJSON(w, http.StatusCreated, meta)
}

func (h *Handler) handleStream(w http.ResponseWriter, r *http.Request) {
	jobID := r.PathValue("jobId")
	h.mu.RLock()
	meta, ok := h.jobs[jobID]
	h.mu.RUnlock()
	if !ok {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "задача не найдена"})
		return
	}

	flusher, ok := w.(http.Flusher)
	if !ok {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "потоковая передача не поддерживается"})
		return
	}

	w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache, no-transform")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")
	flusher.Flush()

	ctx, cancel := context.WithTimeout(r.Context(), h.analysisTimeout)
	defer cancel()

	writeSSE(w, flusher, "status", map[string]any{
		"jobId":     meta.ID,
		"status":    "processing",
		"mediaType": meta.MediaType,
	})

	err := h.analyzer.Stream(ctx, meta.ID, meta.FilePath, meta.MimeType, meta.Confidence, func(ev service.FrameEvent) error {
		eventName := "detection"
		if ev.Completed {
			eventName = "complete"
		}
		writeSSE(w, flusher, eventName, ev)
		return nil
	})

	if err != nil && !errors.Is(err, context.Canceled) {
		writeSSE(w, flusher, "error", map[string]string{
			"jobId":   meta.ID,
			"message": "ошибка обработки видеопотока ML-сервисом",
		})
	}
}

func (h *Handler) handleMedia(w http.ResponseWriter, r *http.Request) {
	fileID := r.PathValue("fileId")
	resolved, err := h.store.ResolvePath(fileID)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "некорректный идентификатор файла"})
		return
	}
	file, err := os.Open(resolved)
	if err != nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "файл не найден"})
		return
	}
	defer func() { _ = file.Close() }()

	stat, err := file.Stat()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "не удалось прочитать файл"})
		return
	}
	http.ServeContent(w, r, fileID, stat.ModTime(), file)
}

func writeSSE(w http.ResponseWriter, flusher http.Flusher, event string, payload any) {
	raw, err := json.Marshal(payload)
	if err != nil {
		return
	}
	_, _ = fmt.Fprintf(w, "event: %s\ndata: %s\n\n", event, raw)
	flusher.Flush()
}

func writeJSON(w http.ResponseWriter, code int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(payload)
}
