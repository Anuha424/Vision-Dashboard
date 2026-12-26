import { FrameInput, FrameResult, HealthStatus, UploadValidationResult } from "./types";

export async function fetchHealth(): Promise<HealthStatus> {
  const started = performance.now();
  const response = await fetch("/api/health", { cache: "no-store" });
  const latencyMs = Math.max(1, Math.round(performance.now() - started));
  if (!response.ok) {
    throw new Error("Сервер недоступен");
  }
  const data = (await response.json()) as Omit<HealthStatus, "latencyMs">;
  return { ...data, latencyMs };
}

export async function fetchPatches(): Promise<string> {
  const response = await fetch("/api/patches", { cache: "no-store" });
  if (!response.ok) {
    throw new Error("Не удалось загрузить файл PATCHS.TXT.");
  }
  return response.text();
}

export async function validateUploadBinary(file: Blob): Promise<UploadValidationResult> {
  const response = await fetch("/api/validate-upload", {
    method: "POST",
    headers: { "Content-Type": file.type || "application/octet-stream" },
    body: file,
  });
  const payload = (await response.json().catch(() => ({}))) as { error?: string } & Partial<UploadValidationResult>;
  if (!response.ok) {
    throw new Error(payload.error || "Ошибка проверки загружаемого файла.");
  }
  return payload as UploadValidationResult;
}

export interface StreamHandlers {
  onStatus: (info: { jobId: string; totalFrames: number; progress: number }) => void;
  onDetection: (frame: FrameResult) => void;
  onComplete: (summary: { totalFrames: number; totalDetections: number; durationMs: number }) => void;
  onError: (message: string) => void;
}

export async function streamAnalysis(
  params: { jobId: string; mediaType: "image" | "video"; fileName: string; frames: FrameInput[] },
  handlers: StreamHandlers,
  signal: AbortSignal
): Promise<void> {
  const response = await fetch("/api/analyze/stream", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
    signal,
  });

  if (!response.ok) {
    const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errPayload.error || `Ошибка сервера (${response.status})`);
  }

  if (!response.body) {
    throw new Error("Поток событий не был открыт сервером.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const dispatchBlock = (block: string) => {
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) {
      return;
    }
    const rawJson = dataLines.join("\n");
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawJson) as Record<string, unknown>;
    } catch {
      return;
    }
    if (eventName === "status") {
      handlers.onStatus({
        jobId: String(parsed.jobId ?? params.jobId),
        totalFrames: Number(parsed.totalFrames ?? params.frames.length),
        progress: Number(parsed.progress ?? 0),
      });
    } else if (eventName === "detection") {
      handlers.onDetection({
        frameIndex: Number(parsed.frameIndex ?? 0),
        timestampMs: Number(parsed.timestampMs ?? 0),
        progress: Number(parsed.progress ?? 0),
        processingMs: Number(parsed.processingMs ?? 0),
        objects: Array.isArray(parsed.objects) ? (parsed.objects as FrameResult["objects"]) : [],
      });
    } else if (eventName === "complete") {
      handlers.onComplete({
        totalFrames: Number(parsed.totalFrames ?? params.frames.length),
        totalDetections: Number(parsed.totalDetections ?? 0),
        durationMs: Number(parsed.durationMs ?? 0),
      });
    } else if (eventName === "error") {
      handlers.onError(String(parsed.message ?? "Ошибка обработки потока."));
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) {
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    let separatorIdx = buffer.indexOf("\n\n");
    while (separatorIdx !== -1) {
      const block = buffer.slice(0, separatorIdx).trim();
      buffer = buffer.slice(separatorIdx + 2);
      if (block.length > 0) {
        dispatchBlock(block);
      }
      separatorIdx = buffer.indexOf("\n\n");
    }
  }

  const tail = buffer.trim();
  if (tail.length > 0) {
    dispatchBlock(tail);
  }
}
