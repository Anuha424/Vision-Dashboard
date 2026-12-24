export type JobStatus = "idle" | "uploading" | "processing" | "ready" | "error";

export interface BBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DetectionObject {
  className: string;
  confidence: number;
  bbox: BBox;
}

export interface FrameResult {
  frameIndex: number;
  timestampMs: number;
  progress: number;
  processingMs: number;
  objects: DetectionObject[];
}

export interface LogEntry {
  id: string;
  frameIndex: number;
  timestampMs: number;
  className: string;
  confidence: number;
  bbox: BBox;
  createdAtMs: number;
}

export interface HealthStatus {
  status: "ok" | "unconfigured" | "offline";
  engine: string;
  model: string;
  configured: boolean;
  uptimeSeconds: number;
  maxUploadBytes: number;
  activeJobs: number;
  completedChecks: number;
  latencyMs: number;
}

export interface SampleScene {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  fileName: string;
}

export interface FrameInput {
  index: number;
  timestampMs: number;
  dataBase64: string;
}

export interface UploadValidationResult {
  fileId: string;
  mimeType: string;
  sizeBytes: number;
  mediaType: "image" | "video";
}
