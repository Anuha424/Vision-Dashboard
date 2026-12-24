package service

import "context"

type BoundingBox struct {
	X      float32 `json:"x"`
	Y      float32 `json:"y"`
	Width  float32 `json:"width"`
	Height float32 `json:"height"`
}

type DetectedObject struct {
	ClassName  string      `json:"className"`
	Confidence float32     `json:"confidence"`
	BBox       BoundingBox `json:"bbox"`
}

type FrameEvent struct {
	JobID        string           `json:"jobId"`
	FrameIndex   int32            `json:"frameIndex"`
	TimestampMs  int64            `json:"timestampMs"`
	Progress     float32          `json:"progress"`
	TotalFrames  int32            `json:"totalFrames"`
	ProcessingMs int32            `json:"processingMs"`
	Objects      []DetectedObject `json:"objects"`
	Completed    bool             `json:"completed"`
}

type HealthResult struct {
	Status      string `json:"status"`
	ModelName   string `json:"modelName"`
	ModelLoaded bool   `json:"modelLoaded"`
}

type AnalyzeParams struct {
	JobID              string
	FilePath           string
	MimeType           string
	Confidence         float32
	SampleEveryNFrames int32
}

type AnalyzerClient interface {
	AnalyzeMedia(ctx context.Context, params AnalyzeParams, onFrame func(FrameEvent) error) error
	HealthCheck(ctx context.Context) (HealthResult, error)
}

type AnalyzerService struct {
	client             AnalyzerClient
	defaultConfidence  float32
	sampleEveryNFrames int32
}

func NewAnalyzerService(client AnalyzerClient, defaultConfidence float32, sampleEveryNFrames int32) *AnalyzerService {
	return &AnalyzerService{
		client:             client,
		defaultConfidence:  defaultConfidence,
		sampleEveryNFrames: sampleEveryNFrames,
	}
}

func (s *AnalyzerService) Stream(ctx context.Context, jobID, filePath, mimeType string, confidence float32, onFrame func(FrameEvent) error) error {
	if confidence <= 0 || confidence > 1 {
		confidence = s.defaultConfidence
	}
	return s.client.AnalyzeMedia(ctx, AnalyzeParams{
		JobID:              jobID,
		FilePath:           filePath,
		MimeType:           mimeType,
		Confidence:         confidence,
		SampleEveryNFrames: s.sampleEveryNFrames,
	}, onFrame)
}

func (s *AnalyzerService) Health(ctx context.Context) (HealthResult, error) {
	return s.client.HealthCheck(ctx)
}
