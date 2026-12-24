import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Film, Image as ImageIcon, Play, RefreshCw, Upload } from "lucide-react";
import { ACCEPTED_EXTENSIONS, getClassColor, SAMPLE_SCENES } from "../constants";
import { computeContainRect, formatBytes, formatTimeMs } from "../media";
import { DetectionObject, FrameResult, JobStatus, SampleScene } from "../types";

interface MediaViewportProps {
  status: JobStatus;
  mediaUrl: string | null;
  mediaType: "image" | "video" | null;
  fileName: string | null;
  fileSizeBytes: number;
  mediaDimensions: { width: number; height: number } | null;
  frames: FrameResult[];
  selectedClass: string | null;
  confidenceThreshold: number;
  errorMessage: string | null;
  seekRequest: { timestampMs: number; nonce: number } | null;
  onSelectFile: (file: File) => void;
  onSelectSample: (scene: SampleScene) => void;
  onRetry: () => void;
  onReset: () => void;
  onActiveTimeChange: (timestampMs: number) => void;
}

function findClosestFrame(frames: FrameResult[], timeMs: number): FrameResult | null {
  if (frames.length === 0) {
    return null;
  }
  if (frames.length === 1) {
    return frames[0];
  }
  let best = frames[0];
  let bestDiff = Math.abs(frames[0].timestampMs - timeMs);
  for (let i = 1; i < frames.length; i += 1) {
    const diff = Math.abs(frames[i].timestampMs - timeMs);
    if (diff < bestDiff) {
      best = frames[i];
      bestDiff = diff;
    }
  }
  return best;
}

export function MediaViewport({
  status,
  mediaUrl,
  mediaType,
  fileName,
  fileSizeBytes,
  mediaDimensions,
  frames,
  selectedClass,
  confidenceThreshold,
  errorMessage,
  seekRequest,
  onSelectFile,
  onSelectSample,
  onRetry,
  onReset,
  onActiveTimeChange,
}: MediaViewportProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [showOverlay, setShowOverlay] = useState(true);
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const [failedSamples, setFailedSamples] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setNaturalSize(mediaDimensions);
    setCurrentTimeMs(0);
  }, [mediaUrl, mediaDimensions]);

  useEffect(() => {
    if (!seekRequest || !videoRef.current || mediaType !== "video") {
      return;
    }
    const targetSec = Math.max(0, seekRequest.timestampMs / 1000);
    videoRef.current.currentTime = targetSec;
    setCurrentTimeMs(seekRequest.timestampMs);
  }, [seekRequest, mediaType]);

  const drawOverlay = useCallback(
    (activeTimeMs: number) => {
      const canvas = canvasRef.current;
      const stage = stageRef.current;
      if (!canvas || !stage) {
        return;
      }
      const rect = stage.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.max(1, Math.round(rect.width * dpr));
      const targetH = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        return;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);

      if (!showOverlay || !mediaUrl) {
        return;
      }

      const frame = findClosestFrame(frames, mediaType === "video" ? activeTimeMs : 0);
      if (!frame) {
        return;
      }

      const dims =
        naturalSize ??
        (imgRef.current && imgRef.current.naturalWidth > 0
          ? { width: imgRef.current.naturalWidth, height: imgRef.current.naturalHeight }
          : videoRef.current && videoRef.current.videoWidth > 0
          ? { width: videoRef.current.videoWidth, height: videoRef.current.videoHeight }
          : null);

      if (!dims) {
        return;
      }

      const fit = computeContainRect(rect.width, rect.height, dims.width, dims.height);
      const visibleObjects: DetectionObject[] = frame.objects.filter(
        (obj) =>
          obj.confidence >= confidenceThreshold &&
          (!selectedClass || obj.className === selectedClass)
      );

      ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
      ctx.textBaseline = "top";

      for (const obj of visibleObjects) {
        const x = fit.x + obj.bbox.x * fit.width;
        const y = fit.y + obj.bbox.y * fit.height;
        const w = obj.bbox.width * fit.width;
        const h = obj.bbox.height * fit.height;
        const color = getClassColor(obj.className);

        ctx.fillStyle = `${color}22`;
        ctx.fillRect(x, y, w, h);

        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, w, h);

        const labelText = `${obj.className} ${Math.round(obj.confidence * 100)}%`;
        const metrics = ctx.measureText(labelText);
        const padX = 6;
        const tagH = 18;
        const tagW = metrics.width + padX * 2;
        const tagX = Math.max(fit.x, Math.min(x, fit.x + fit.width - tagW));
        const tagY = y - tagH >= fit.y ? y - tagH : y;

        ctx.fillStyle = color;
        ctx.fillRect(tagX, tagY, tagW, tagH);

        ctx.fillStyle = "#0b0d12";
        ctx.fillText(labelText, tagX + padX, tagY + 3);
      }
    },
    [showOverlay, mediaUrl, frames, mediaType, naturalSize, confidenceThreshold, selectedClass]
  );

  useEffect(() => {
    drawOverlay(currentTimeMs);
  }, [drawOverlay, currentTimeMs]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) {
      return;
    }
    const observer = new ResizeObserver(() => {
      drawOverlay(currentTimeMs);
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [drawOverlay, currentTimeMs]);

  useEffect(() => {
    if (mediaType !== "video" || !videoRef.current) {
      return;
    }
    const video = videoRef.current;
    let rafId = 0;

    const tick = () => {
      const ms = Math.round(video.currentTime * 1000);
      setCurrentTimeMs(ms);
      onActiveTimeChange(ms);
      drawOverlay(ms);
      if (!video.paused && !video.ended) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onPlay = () => {
      rafId = window.requestAnimationFrame(tick);
    };
    const onTimeUpdate = () => {
      const ms = Math.round(video.currentTime * 1000);
      setCurrentTimeMs(ms);
      onActiveTimeChange(ms);
      drawOverlay(ms);
    };
    const onLoaded = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        setNaturalSize({ width: video.videoWidth, height: video.videoHeight });
      }
      drawOverlay(0);
    };

    video.addEventListener("play", onPlay);
    video.addEventListener("timeupdate", onTimeUpdate);
    video.addEventListener("seeked", onTimeUpdate);
    video.addEventListener("loadedmetadata", onLoaded);

    return () => {
      window.cancelAnimationFrame(rafId);
      video.removeEventListener("play", onPlay);
      video.removeEventListener("timeupdate", onTimeUpdate);
      video.removeEventListener("seeked", onTimeUpdate);
      video.removeEventListener("loadedmetadata", onLoaded);
    };
  }, [mediaType, mediaUrl, drawOverlay, onActiveTimeChange]);

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      onSelectFile(file);
    }
  };

  const activeFrame = findClosestFrame(frames, mediaType === "video" ? currentTimeMs : 0);
  const visibleCount = activeFrame
    ? activeFrame.objects.filter(
        (obj) => obj.confidence >= confidenceThreshold && (!selectedClass || obj.className === selectedClass)
      ).length
    : 0;

  return (
    <section className="bento-card-flush flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
        <div className="min-w-0">
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Просмотр и разметка объектов
          </h2>
          <p className="mt-0.5 truncate text-xs text-slate-400">
            {fileName ? (
              <>
                <span className="text-slate-300">{fileName}</span>
                {fileSizeBytes > 0 && (
                  <>
                    <span className="mx-1.5 text-slate-600">·</span>
                    <span className="font-mono-tabular">{formatBytes(fileSizeBytes)}</span>
                  </>
                )}
                {naturalSize && (
                  <>
                    <span className="mx-1.5 text-slate-600">·</span>
                    <span className="font-mono-tabular">
                      {naturalSize.width}×{naturalSize.height}
                    </span>
                  </>
                )}
              </>
            ) : (
              "JPEG, PNG, MP4 (H.264) или WebM · до 25 МБ"
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {mediaUrl && (
            <>
              <button
                type="button"
                onClick={() => setShowOverlay((prev) => !prev)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showOverlay
                    ? "border-blue-500/40 bg-blue-500/15 text-blue-300"
                    : "border-white/10 bg-transparent text-slate-300 hover:bg-white/5"
                }`}
              >
                {showOverlay ? "Рамки вкл." : "Рамки выкл."}
              </button>
              <button
                type="button"
                onClick={onReset}
                className="rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Новый файл
              </button>
            </>
          )}
        </div>
      </div>

      <div
        ref={stageRef}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`relative flex min-h-[340px] w-full flex-1 flex-col justify-center bg-[#090b0f] sm:min-h-[420px] lg:min-h-[460px] ${
          isDragging ? "outline-2 outline-dashed outline-blue-500 -outline-offset-4" : ""
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_EXTENSIONS}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onSelectFile(file);
            }
            e.target.value = "";
          }}
        />

        {!mediaUrl ? (
          <div className="flex flex-col items-center justify-between gap-6 p-6 sm:p-8">
            <div className="flex max-w-md flex-col items-center text-center">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-white/[0.03] text-slate-200">
                <Upload className="h-5 w-5" />
              </div>
              <h3 className="font-display text-lg font-semibold text-slate-100 text-balance">
                Загрузите изображение или видео для анализа
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">
                Перетащите файл в эту область или выберите с устройства. Система проверит MIME по содержимому и выполнит потоковую детекцию объектов COCO.
              </p>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#3b82f6] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#2563eb] cursor-pointer whitespace-nowrap"
              >
                <Upload className="h-4 w-4" />
                Выбрать файл
              </button>
              <div className="mt-3 flex items-center gap-3 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <ImageIcon className="h-3.5 w-3.5" />
                  JPEG / PNG
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Film className="h-3.5 w-3.5" />
                  MP4 / WebM
                </span>
              </div>
            </div>

            <div className="w-full border-t border-white/10 pt-5">
              <p className="mb-3 text-xs font-medium text-slate-400">
                Быстрый старт на тестовых сценах
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {SAMPLE_SCENES.map((scene) => (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={() => onSelectSample(scene)}
                    className="group flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#151820] text-left transition-transform duration-200 hover:-translate-y-0.5 hover:border-white/20 cursor-pointer"
                  >
                    <div className="relative aspect-video w-full overflow-hidden bg-[#10131a]">
                      {failedSamples[scene.id] ? (
                        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-800 to-slate-900 text-xs text-slate-400">
                          {scene.title}
                        </div>
                      ) : (
                        <img
                          src={scene.imageUrl}
                          alt={scene.title}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedSamples((prev) => ({ ...prev, [scene.id]: true }))
                          }
                          className="h-full w-full object-cover opacity-90 transition-opacity duration-200 group-hover:opacity-100"
                        />
                      )}
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
                      <span className="pointer-events-none absolute right-2.5 bottom-2.5 inline-flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white opacity-90 transition-transform duration-200 group-hover:scale-105">
                        <Play className="h-3.5 w-3.5 translate-x-0.5" />
                      </span>
                    </div>
                    <div className="px-3 py-2.5">
                      <div className="truncate text-xs font-semibold text-slate-100">
                        {scene.title}
                      </div>
                      <div className="mt-0.5 truncate text-[11px] text-slate-400">
                        {scene.subtitle}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="relative h-full w-full flex-1">
            {mediaType === "video" ? (
              <video
                ref={videoRef}
                src={mediaUrl}
                controls
                playsInline
                className="h-[340px] w-full object-contain sm:h-[420px] lg:h-[460px]"
              />
            ) : (
              <img
                ref={imgRef}
                src={mediaUrl}
                alt={fileName || "Загруженное изображение"}
                referrerPolicy="no-referrer"
                onLoad={(e) => {
                  const target = e.currentTarget;
                  if (target.naturalWidth > 0 && target.naturalHeight > 0) {
                    setNaturalSize({ width: target.naturalWidth, height: target.naturalHeight });
                  }
                  drawOverlay(0);
                }}
                className="h-[340px] w-full object-contain sm:h-[420px] lg:h-[460px]"
              />
            )}

            <canvas
              ref={canvasRef}
              className="pointer-events-none absolute inset-0 h-full w-full"
            />

            {status === "error" && errorMessage && (
              <div className="absolute inset-0 flex items-center justify-center bg-[#090b0f]/85 p-6">
                <div className="flex max-w-md flex-col items-center text-center">
                  <AlertCircle className="h-8 w-8 text-red-400" />
                  <h3 className="mt-3 font-display text-base font-semibold text-slate-100">
                    Не удалось обработать медиафайл
                  </h3>
                  <p className="mt-1.5 text-sm text-slate-300">{errorMessage}</p>
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={onRetry}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#2563eb] cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Повторить
                    </button>
                    <button
                      type="button"
                      onClick={onReset}
                      className="rounded-lg border border-white/15 px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-white/5 cursor-pointer"
                    >
                      Выбрать другой файл
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {mediaUrl && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-5 py-2.5 text-xs text-slate-400">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-tabular text-slate-200">
              Кадр {activeFrame ? activeFrame.frameIndex + 1 : 0}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              {formatTimeMs(mediaType === "video" ? currentTimeMs : 0)}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              В кадре:{" "}
              <strong className="font-mono-tabular font-semibold text-slate-100">
                {visibleCount}
              </strong>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span>Порог confidence:</span>
            <span className="font-mono-tabular text-slate-200">
              {Math.round(confidenceThreshold * 100)}%
            </span>
            {selectedClass && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular text-blue-300">{selectedClass}</span>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
