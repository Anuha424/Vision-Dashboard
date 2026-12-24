import { MAX_FRAME_DIMENSION, MAX_VIDEO_SAMPLE_FRAMES } from "./constants";
import { FrameInput } from "./types";

export function formatTimeMs(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const totalSeconds = Math.floor(clamped / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const tenths = Math.floor((clamped % 1000) / 100);
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${tenths}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 Б";
  }
  if (bytes < 1024) {
    return `${bytes} Б`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} КБ`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

export function computeContainRect(
  containerW: number,
  containerH: number,
  naturalW: number,
  naturalH: number
): { x: number; y: number; width: number; height: number } {
  if (containerW <= 0 || containerH <= 0 || naturalW <= 0 || naturalH <= 0) {
    return { x: 0, y: 0, width: containerW, height: containerH };
  }
  const containerRatio = containerW / containerH;
  const mediaRatio = naturalW / naturalH;
  if (mediaRatio > containerRatio) {
    const width = containerW;
    const height = width / mediaRatio;
    return { x: 0, y: (containerH - height) / 2, width, height };
  }
  const height = containerH;
  const width = height * mediaRatio;
  return { x: (containerW - width) / 2, y: 0, width, height };
}

function drawResizedJpeg(source: HTMLImageElement | HTMLVideoElement, sourceW: number, sourceH: number): string {
  const scale = Math.min(1, MAX_FRAME_DIMENSION / Math.max(sourceW, sourceH));
  const width = Math.max(1, Math.round(sourceW * scale));
  const height = Math.max(1, Math.round(sourceH * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Не удалось инициализировать canvas для подготовки кадра.");
  }
  ctx.drawImage(source, 0, 0, width, height);
  const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
  const commaIdx = dataUrl.indexOf(",");
  return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
}

export function encodeImageUrlToFrame(url: string): Promise<{ frame: FrameInput; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const dataBase64 = drawResizedJpeg(img, img.naturalWidth, img.naturalHeight);
        resolve({
          frame: { index: 0, timestampMs: 0, dataBase64 },
          width: img.naturalWidth,
          height: img.naturalHeight,
        });
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error("Не удалось прочитать изображение."));
    img.src = url;
  });
}

function seekVideoElement(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error("Таймаут перемотки видео при извлечении кадра."));
    }, 10000);

    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("Не удалось декодировать кадр видео."));
    };
    const cleanup = () => {
      window.clearTimeout(timeout);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
    };

    video.addEventListener("seeked", onSeeked, { once: true });
    video.addEventListener("error", onError, { once: true });
    video.currentTime = Math.max(0, Math.min(timeSec, Math.max(0, video.duration - 0.05)));
  });
}

export async function extractVideoFrames(
  videoUrl: string,
  signal?: AbortSignal
): Promise<{ frames: FrameInput[]; width: number; height: number; durationMs: number }> {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";

  await new Promise<void>((resolve, reject) => {
    const onLoaded = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("Формат видео не поддерживается браузером. Используйте MP4 (H.264) или WebM."));
    };
    const cleanup = () => {
      video.removeEventListener("loadeddata", onLoaded);
      video.removeEventListener("error", onError);
    };
    video.addEventListener("loadeddata", onLoaded, { once: true });
    video.addEventListener("error", onError, { once: true });
    video.src = videoUrl;
  });

  const durationSec = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
  const targetCount = Math.max(2, Math.min(MAX_VIDEO_SAMPLE_FRAMES, Math.ceil(durationSec / 2)));
  const frames: FrameInput[] = [];

  for (let i = 0; i < targetCount; i += 1) {
    if (signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    const timeSec = targetCount === 1 ? 0 : (durationSec * i) / targetCount;
    await seekVideoElement(video, timeSec);
    const dataBase64 = drawResizedJpeg(video, video.videoWidth || 1280, video.videoHeight || 720);
    frames.push({
      index: i,
      timestampMs: Math.round(timeSec * 1000),
      dataBase64,
    });
  }

  return {
    frames,
    width: video.videoWidth || 1280,
    height: video.videoHeight || 720,
    durationMs: Math.round(durationSec * 1000),
  };
}
