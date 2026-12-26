import "dotenv/config";
import crypto from "crypto";
import fs from "fs";
import http from "http";
import os from "os";
import path from "path";
import express, { Request, Response } from "express";
import { GoogleGenAI } from "@google/genai";
import { createServer as createViteServer } from "vite";

interface BBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface DetectionItem {
  className: string;
  confidence: number;
  bbox: BBox;
}

interface RawModelDetection {
  label?: unknown;
  confidence?: unknown;
  box_2d?: unknown;
}

interface FramePayload {
  index: number;
  timestampMs: number;
  dataBase64: string;
  mimeType: string;
}

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = "gemini-helium";
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const MAX_FRAME_BYTES = 8 * 1024 * 1024;
const MAX_FRAMES_PER_JOB = 24;
const FRAME_TIMEOUT_MS = 45000;
const STORAGE_ROOT = path.resolve(os.tmpdir(), "vision-dashboard-uploads");

fs.mkdirSync(STORAGE_ROOT, { recursive: true });

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

let activeJobs = 0;
let completedChecks = 0;
const startedAt = Date.now();

const DETECTION_SCHEMA = {
  type: "array",
  items: {
    type: "object",
    properties: {
      label: {
        type: "string",
        description: "Standard English COCO object class label in lowercase (e.g. person, car, bus, bicycle, truck, motorcycle, traffic light, dog, cat, backpack, handbag, suitcase, laptop, cell phone, tv, chair, cup, bottle, potted plant, book, keyboard, mouse).",
      },
      confidence: {
        type: "number",
        description: "Detection confidence score between 0.0 and 1.0.",
      },
      box_2d: {
        type: "array",
        items: { type: "number" },
        description: "Bounding box coordinates [ymin, xmin, ymax, xmax] normalized to 0..1000 integer scale.",
      },
    },
    required: ["label", "confidence", "box_2d"],
  },
};

const SYSTEM_INSTRUCTION =
  "You are a precise YOLOv8-compatible object detection engine. Detect all clearly visible objects using standard English lowercase COCO class names (such as person, car, bus, truck, bicycle, motorcycle, traffic light, stop sign, dog, cat, backpack, handbag, umbrella, bottle, cup, chair, couch, potted plant, dining table, tv, laptop, mouse, keyboard, cell phone, book, clock, vase, suitcase, fork, knife, spoon, bowl). Return only a JSON array where each item has label, confidence (0.0 to 1.0), and box_2d as [ymin, xmin, ymax, xmax] on a 0 to 1000 scale matching the exact object boundaries.";

function detectMimeFromBuffer(buf: Buffer): string | null {
  if (buf.length < 12) {
    return null;
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    buf[0] === 0x1a &&
    buf[1] === 0x45 &&
    buf[2] === 0xdf &&
    buf[3] === 0xa3
  ) {
    return "video/webm";
  }
  if (buf.subarray(4, 8).toString("ascii") === "ftyp") {
    return "video/mp4";
  }
  return null;
}

function sanitizeExtension(mime: string): string {
  switch (mime) {
    case "image/jpeg":
      return ".jpg";
    case "image/png":
      return ".png";
    case "video/mp4":
      return ".mp4";
    case "video/webm":
      return ".webm";
    default:
      return ".bin";
  }
}

function resolveSafeUploadPath(fileId: string): string | null {
  if (!/^[a-f0-9-]{8,64}\.(jpg|png|mp4|webm)$/.test(fileId)) {
    return null;
  }
  const resolved = path.resolve(STORAGE_ROOT, fileId);
  if (!resolved.startsWith(STORAGE_ROOT + path.sep)) {
    return null;
  }
  return resolved;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  if (value < 0) {
    return 0;
  }
  if (value > 1) {
    return 1;
  }
  return value;
}

function normalizeDetections(raw: unknown): DetectionItem[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const items: DetectionItem[] = [];
  for (const entry of raw as RawModelDetection[]) {
    if (!entry || typeof entry.label !== "string" || !Array.isArray(entry.box_2d) || entry.box_2d.length !== 4) {
      continue;
    }
    const label = entry.label.trim().toLowerCase().slice(0, 48);
    if (!label) {
      continue;
    }
    const confNum = typeof entry.confidence === "number" ? entry.confidence : 0.7;
    const confidence = clamp01(confNum);
    const coords = entry.box_2d.map((n) => (typeof n === "number" ? n : NaN));
    if (coords.some((n) => !Number.isFinite(n))) {
      continue;
    }
    const maxVal = Math.max(...coords);
    const scale = maxVal > 1.5 ? 1000 : 1;
    const ymin = clamp01(coords[0] / scale);
    const xmin = clamp01(coords[1] / scale);
    const ymax = clamp01(coords[2] / scale);
    const xmax = clamp01(coords[3] / scale);
    const width = clamp01(xmax - xmin);
    const height = clamp01(ymax - ymin);
    if (width < 0.005 || height < 0.005) {
      continue;
    }
    items.push({
      className: label,
      confidence: Math.round(confidence * 1000) / 1000,
      bbox: {
        x: Math.round(xmin * 10000) / 10000,
        y: Math.round(ymin * 10000) / 10000,
        width: Math.round(width * 10000) / 10000,
        height: Math.round(height * 10000) / 10000,
      },
    });
  }
  return items.sort((a, b) => b.confidence - a.confidence).slice(0, 60);
}

function sendSseEvent(res: Response, eventName: string, data: unknown): void {
  if (res.writableEnded || res.destroyed) {
    return;
  }
  res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
}

function formatProviderError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  if (message.includes("API_KEY_INVALID") || message.includes("PERMISSION_DENIED") || message.includes("403")) {
    return "Ошибка доступа к сервису распознавания. Проверьте настройку API-ключа в параметрах среды.";
  }
  if (message.includes("RESOURCE_EXHAUSTED") || message.includes("429")) {
    return "Превышена квота запросов к сервису распознавания. Повторите попытку позже.";
  }
  if (message.includes("AbortError") || message.toLowerCase().includes("abort")) {
    return "Обработка отменена.";
  }
  if (message.includes("timeout")) {
    return "Превышено время ожидания ответа от сервиса распознавания.";
  }
  return "Не удалось выполнить анализ кадра. Проверьте соединение и повторите попытку.";
}

async function detectFrameWithRetry(
  frame: FramePayload,
  signal: AbortSignal
): Promise<DetectionItem[]> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (signal.aborted) {
      throw new Error("AbortError");
    }
    const timeoutController = new AbortController();
    const timer = setTimeout(() => timeoutController.abort(), FRAME_TIMEOUT_MS);
    const onParentAbort = () => timeoutController.abort();
    signal.addEventListener("abort", onParentAbort, { once: true });
    try {
      const interaction = await ai.interactions.create(
        {
          model: MODEL_NAME,
          system_instruction: SYSTEM_INSTRUCTION,
          generation_config: {
            thinking_level: "low",
          },
          input: [
            {
              type: "image",
              mime_type: frame.mimeType,
              data: frame.dataBase64,
            },
            {
              type: "text",
              text: "Detect all objects in this frame using standard English COCO class labels. Return tight bounding boxes.",
            },
          ],
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: DETECTION_SCHEMA,
          },
          store: false,
        },
        { signal: timeoutController.signal }
      );
      const rawText = interaction.output_text?.trim() ?? "[]";
      const parsed: unknown = JSON.parse(rawText);
      return normalizeDetections(parsed);
    } catch (err) {
      lastError = err;
      if (signal.aborted) {
        throw err;
      }
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 600));
      }
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", onParentAbort);
    }
  }
  throw lastError;
}

function validateAndDecodeBase64(dataBase64: string): { buffer: Buffer; mime: string } | null {
  if (typeof dataBase64 !== "string" || dataBase64.length === 0) {
    return null;
  }
  const cleaned = dataBase64.replace(/^data:[^;]+;base64,/, "");
  const estimatedBytes = Math.floor((cleaned.length * 3) / 4);
  if (estimatedBytes > MAX_FRAME_BYTES || estimatedBytes < 16) {
    return null;
  }
  const buffer = Buffer.from(cleaned, "base64");
  const mime = detectMimeFromBuffer(buffer);
  if (mime !== "image/jpeg" && mime !== "image/png") {
    return null;
  }
  return { buffer, mime };
}

async function createApp(): Promise<express.Express> {
  const app = express();
  app.disable("x-powered-by");

  app.get("/api/health", (_req: Request, res: Response) => {
    const keyConfigured = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
    res.json({
      status: keyConfigured ? "ok" : "unconfigured",
      engine: "Gemini Vision API",
      model: MODEL_NAME,
      configured: keyConfigured,
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
      maxUploadBytes: MAX_UPLOAD_BYTES,
      activeJobs,
      completedChecks,
    });
  });

  const patchesPath = path.resolve(process.cwd(), "PATCHS.TXT");

  app.get("/api/patches", (_req: Request, res: Response) => {
    fs.readFile(patchesPath, "utf-8", (err, content) => {
      if (err) {
        res.status(404).type("text/plain; charset=utf-8").send("PATCHS.TXT не найден.");
        return;
      }
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "no-store");
      res.type("text/plain; charset=utf-8").send(content);
    });
  });

  app.post(
    "/api/validate-upload",
    express.raw({ type: "*/*", limit: MAX_UPLOAD_BYTES + 1024 }),
    (req: Request, res: Response) => {
      const body = req.body;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        res.status(400).json({ error: "Файл пуст или не был передан." });
        return;
      }
      if (body.length > MAX_UPLOAD_BYTES) {
        res.status(413).json({ error: "Размер файла превышает лимит 25 МБ." });
        return;
      }
      const detectedMime = detectMimeFromBuffer(body);
      if (!detectedMime) {
        res.status(415).json({ error: "Неподдерживаемый формат файла. Допустимы JPEG, PNG, MP4 (H.264) и WebM." });
        return;
      }
      const fileId = `${crypto.randomUUID()}${sanitizeExtension(detectedMime)}`;
      const targetPath = resolveSafeUploadPath(fileId);
      if (!targetPath) {
        res.status(400).json({ error: "Недопустимый идентификатор файла." });
        return;
      }
      fs.writeFile(targetPath, body, (err) => {
        if (err) {
          res.status(500).json({ error: "Не удалось сохранить файл во временное хранилище." });
          return;
        }
        setTimeout(() => {
          fs.unlink(targetPath, () => undefined);
        }, 5 * 60 * 1000).unref();
        res.json({
          fileId,
          mimeType: detectedMime,
          sizeBytes: body.length,
          mediaType: detectedMime.startsWith("video/") ? "video" : "image",
        });
      });
    }
  );

  app.post("/api/analyze/stream", express.json({ limit: "32mb" }), async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY.trim().length === 0) {
      res.status(503).json({ error: "Ключ API не настроен на сервере. Добавьте GEMINI_API_KEY в настройки среды." });
      return;
    }

    const rawBody = req.body as {
      jobId?: unknown;
      mediaType?: unknown;
      fileName?: unknown;
      frames?: unknown;
    };

    if (!Array.isArray(rawBody?.frames) || rawBody.frames.length === 0) {
      res.status(400).json({ error: "Не переданы кадры для анализа." });
      return;
    }

    if (rawBody.frames.length > MAX_FRAMES_PER_JOB) {
      res.status(400).json({ error: `Максимум ${MAX_FRAMES_PER_JOB} кадров за один запуск.` });
      return;
    }

    const validatedFrames: FramePayload[] = [];
    for (let i = 0; i < rawBody.frames.length; i += 1) {
      const candidate = rawBody.frames[i] as {
        index?: unknown;
        timestampMs?: unknown;
        dataBase64?: unknown;
      };
      if (!candidate || typeof candidate.dataBase64 !== "string") {
        res.status(400).json({ error: "Некорректные данные кадра." });
        return;
      }
      const decoded = validateAndDecodeBase64(candidate.dataBase64);
      if (!decoded) {
        res.status(415).json({ error: "Каждый кадр должен быть валидным JPEG или PNG до 8 МБ." });
        return;
      }
      validatedFrames.push({
        index: typeof candidate.index === "number" && Number.isFinite(candidate.index) ? candidate.index : i,
        timestampMs:
          typeof candidate.timestampMs === "number" && Number.isFinite(candidate.timestampMs) && candidate.timestampMs >= 0
            ? Math.round(candidate.timestampMs)
            : i * 1000,
        dataBase64: decoded.buffer.toString("base64"),
        mimeType: decoded.mime,
      });
    }

    const jobId =
      typeof rawBody.jobId === "string" && /^[a-zA-Z0-9_-]{4,64}$/.test(rawBody.jobId)
        ? rawBody.jobId
        : crypto.randomUUID();
    const mediaType = rawBody.mediaType === "video" ? "video" : "image";

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();

    const abortController = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    };
    req.on("close", onClose);

    activeJobs += 1;
    const jobStart = Date.now();
    const classCounts: Record<string, number> = {};
    let totalDetections = 0;

    try {
      sendSseEvent(res, "status", {
        jobId,
        status: "processing",
        mediaType,
        totalFrames: validatedFrames.length,
        progress: 2,
      });

      for (let i = 0; i < validatedFrames.length; i += 1) {
        if (abortController.signal.aborted) {
          break;
        }
        const frame = validatedFrames[i];
        const frameStart = Date.now();
        const objects = await detectFrameWithRetry(frame, abortController.signal);
        const processingMs = Date.now() - frameStart;

        for (const obj of objects) {
          classCounts[obj.className] = (classCounts[obj.className] ?? 0) + 1;
          totalDetections += 1;
        }

        const progress = Math.round(((i + 1) / validatedFrames.length) * 100);
        sendSseEvent(res, "detection", {
          jobId,
          frameIndex: frame.index,
          totalFrames: validatedFrames.length,
          timestampMs: frame.timestampMs,
          progress,
          processingMs,
          objects,
        });
      }

      if (!abortController.signal.aborted) {
        completedChecks += 1;
        sendSseEvent(res, "complete", {
          jobId,
          totalFrames: validatedFrames.length,
          totalDetections,
          durationMs: Date.now() - jobStart,
          classCounts,
        });
      }
    } catch (err) {
      if (!abortController.signal.aborted) {
        sendSseEvent(res, "error", {
          jobId,
          message: formatProviderError(err),
        });
      }
    } finally {
      activeJobs = Math.max(0, activeJobs - 1);
      req.off("close", onClose);
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  return app;
}

async function main(): Promise<void> {
  const app = await createApp();
  const server = http.createServer(app);

  server.listen(PORT, "0.0.0.0", () => {
    process.stdout.write(`Vision Dashboard listening on http://0.0.0.0:${PORT}\n`);
  });

  const shutdown = () => {
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => {
      process.exit(1);
    }, 5000).unref();
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  process.stderr.write(`${String(err)}\n`);
  process.exit(1);
});
