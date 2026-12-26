package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"vision-gateway/internal/service"
	"vision-gateway/internal/storage"
)

type fakeMLClient struct {
	events []service.FrameEvent
	err    error
}

func (f *fakeMLClient) AnalyzeMedia(_ context.Context, params service.AnalyzeParams, onFrame func(service.FrameEvent) error) error {
	if f.err != nil {
		return f.err
	}
	for _, ev := range f.events {
		ev.JobID = params.JobID
		if err := onFrame(ev); err != nil {
			return err
		}
	}
	return nil
}

func (f *fakeMLClient) HealthCheck(_ context.Context) (service.HealthResult, error) {
	return service.HealthResult{
		Status:      "ok",
		ModelName:   "yolov8n",
		ModelLoaded: true,
	}, nil
}

func newTestHandler(t *testing.T, client service.AnalyzerClient, maxBytes int64) *Handler {
	t.Helper()
	store, err := storage.NewLocalStorage(t.TempDir(), maxBytes)
	if err != nil {
		t.Fatalf("failed to create storage: %v", err)
	}
	svc := service.NewAnalyzerService(client, 0.35, 5)
	return New(store, svc, "", 10*time.Second, maxBytes)
}

func buildMultipartUpload(t *testing.T, fileName string, content []byte) (*bytes.Buffer, string) {
	t.Helper()
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	part, err := writer.CreateFormFile("file", fileName)
	if err != nil {
		t.Fatalf("failed to create form file: %v", err)
	}
	if _, err := part.Write(content); err != nil {
		t.Fatalf("failed to write content: %v", err)
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("failed to close writer: %v", err)
	}
	return &body, writer.FormDataContentType()
}

func TestHealthEndpoint(t *testing.T) {
	h := newTestHandler(t, &fakeMLClient{}, 1024*1024)
	req := httptest.NewRequest(http.MethodGet, "/api/health", nil)
	rec := httptest.NewRecorder()
	h.Routes().ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	var payload map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatalf("invalid json: %v", err)
	}
	if payload["modelName"] != "yolov8n" {
		t.Fatalf("unexpected model name: %v", payload["modelName"])
	}
}

func TestUploadAndStreamJPEG(t *testing.T) {
	client := &fakeMLClient{
		events: []service.FrameEvent{
			{
				FrameIndex:  0,
				TimestampMs: 0,
				Progress:    100,
				TotalFrames: 1,
				Objects: []service.DetectedObject{
					{
						ClassName:  "person",
						Confidence: 0.91,
						BBox:       service.BoundingBox{X: 0.1, Y: 0.2, Width: 0.3, Height: 0.4},
					},
				},
			},
			{
				FrameIndex:  0,
				Progress:    100,
				TotalFrames: 1,
				Completed:   true,
			},
		},
	}

	h := newTestHandler(t, client, 1024*1024)
	jpegBytes := append([]byte{0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 'J', 'F', 'I', 'F', 0x00}, make([]byte, 32)...)
	body, contentType := buildMultipartUpload(t, "test.jpg", jpegBytes)

	uploadReq := httptest.NewRequest(http.MethodPost, "/api/upload", body)
	uploadReq.Header.Set("Content-Type", contentType)
	uploadRec := httptest.NewRecorder()
	h.Routes().ServeHTTP(uploadRec, uploadReq)

	if uploadRec.Code != http.StatusCreated {
		t.Fatalf("expected 201, got %d: %s", uploadRec.Code, uploadRec.Body.String())
	}

	var meta JobMeta
	if err := json.Unmarshal(uploadRec.Body.Bytes(), &meta); err != nil {
		t.Fatalf("invalid meta json: %v", err)
	}

	streamReq := httptest.NewRequest(http.MethodGet, "/api/stream/"+meta.ID, nil)
	streamRec := httptest.NewRecorder()
	h.Routes().ServeHTTP(streamRec, streamReq)

	if streamRec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", streamRec.Code)
	}
	output := streamRec.Body.String()
	if !strings.Contains(output, "event: detection") || !strings.Contains(output, "person") || !strings.Contains(output, "event: complete") {
		t.Fatalf("unexpected sse payload: %s", output)
	}
}

func TestUploadRejectsUnsupportedMIME(t *testing.T) {
	h := newTestHandler(t, &fakeMLClient{}, 1024*1024)
	body, contentType := buildMultipartUpload(t, "fake.jpg", []byte("plain text not an image"))

	req := httptest.NewRequest(http.MethodPost, "/api/upload", body)
	req.Header.Set("Content-Type", contentType)
	rec := httptest.NewRecorder()
	h.Routes().ServeHTTP(rec, req)

	if rec.Code != http.StatusUnsupportedMediaType {
		t.Fatalf("expected 415, got %d", rec.Code)
	}
}

func TestUploadRejectsOversizedFile(t *testing.T) {
	h := newTestHandler(t, &fakeMLClient{}, 64)
	oversized := append([]byte{0xff, 0xd8, 0xff, 0xe0}, make([]byte, 128)...)
	body, contentType := buildMultipartUpload(t, "big.jpg", oversized)

	req := httptest.NewRequest(http.MethodPost, "/api/upload", body)
	req.Header.Set("Content-Type", contentType)
	rec := httptest.NewRecorder()
	h.Routes().ServeHTTP(rec, req)

	if rec.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("expected 413, got %d", rec.Code)
	}
}

func TestMediaRejectsPathTraversal(t *testing.T) {
	h := newTestHandler(t, &fakeMLClient{}, 1024)
	req := httptest.NewRequest(http.MethodGet, "/api/media/..%2F..%2Fetc%2Fpasswd", nil)
	rec := httptest.NewRecorder()
	h.Routes().ServeHTTP(rec, req)

	if rec.Code != http.StatusBadRequest && rec.Code != http.StatusNotFound {
		t.Fatalf("expected 400 or 404, got %d", rec.Code)
	}
}

func TestPatchesEndpoint(t *testing.T) {
	h := newTestHandler(t, &fakeMLClient{}, 1024)
	tmpFile := t.TempDir() + "/PATCHS.TXT"
	expected := "[2026-12-26] v1.1.0\n- Design update\n"
	if err := os.WriteFile(tmpFile, []byte(expected), 0o600); err != nil {
		t.Fatalf("failed writing temp patch file: %v", err)
	}
	h.SetPatchesFile(tmpFile)

	req := httptest.NewRequest(http.MethodGet, "/api/patches", nil)
	rec := httptest.NewRecorder()
	h.Routes().ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	if rec.Body.String() != expected {
		t.Fatalf("unexpected body: %q", rec.Body.String())
	}
}
