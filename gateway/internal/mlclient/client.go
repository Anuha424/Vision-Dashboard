package mlclient

import (
	"context"
	"errors"
	"io"

	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"
	"vision-gateway/internal/pb"
	"vision-gateway/internal/service"
)

type Client struct {
	conn   *grpc.ClientConn
	client pb.VisionServiceClient
}

func New(addr string) (*Client, error) {
	conn, err := grpc.NewClient(addr, grpc.WithTransportCredentials(insecure.NewCredentials()))
	if err != nil {
		return nil, err
	}
	return &Client{
		conn:   conn,
		client: pb.NewVisionServiceClient(conn),
	}, nil
}

func (c *Client) Close() error {
	return c.conn.Close()
}

func (c *Client) AnalyzeMedia(ctx context.Context, params service.AnalyzeParams, onFrame func(service.FrameEvent) error) error {
	stream, err := c.client.AnalyzeMedia(ctx, &pb.AnalyzeRequest{
		JobId:                params.JobID,
		FilePath:             params.FilePath,
		MimeType:             params.MimeType,
		ConfidenceThreshold:  params.Confidence,
		SampleEveryNFrames:   params.SampleEveryNFrames,
	})
	if err != nil {
		return err
	}

	for {
		msg, err := stream.Recv()
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			return err
		}

		objects := make([]service.DetectedObject, 0, len(msg.GetObjects()))
		for _, obj := range msg.GetObjects() {
			box := obj.GetBbox()
			objects = append(objects, service.DetectedObject{
				ClassName:  obj.GetClassName(),
				Confidence: obj.GetConfidence(),
				BBox: service.BoundingBox{
					X:      box.GetX(),
					Y:      box.GetY(),
					Width:  box.GetWidth(),
					Height: box.GetHeight(),
				},
			})
		}

		event := service.FrameEvent{
			JobID:        msg.GetJobId(),
			FrameIndex:   msg.GetFrameIndex(),
			TimestampMs:  msg.GetTimestampMs(),
			Progress:     msg.GetProgress(),
			TotalFrames:  msg.GetTotalFrames(),
			ProcessingMs: msg.GetProcessingMs(),
			Objects:      objects,
			Completed:    msg.GetCompleted(),
		}
		if err := onFrame(event); err != nil {
			return err
		}
	}
}

func (c *Client) HealthCheck(ctx context.Context) (service.HealthResult, error) {
	resp, err := c.client.HealthCheck(ctx, &pb.HealthRequest{})
	if err != nil {
		return service.HealthResult{}, err
	}
	return service.HealthResult{
		Status:      resp.GetStatus(),
		ModelName:   resp.GetModelName(),
		ModelLoaded: resp.GetModelLoaded(),
	}, nil
}
