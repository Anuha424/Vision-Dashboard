import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Film, Image as ImageIcon, Play, RefreshCw, Upload } from "lucide-react";
import { ACCEPTED_EXTENSIONS, getClassColor, SAMPLE_SCENES } from "../constants";
import { computeContainRect, formatBytes, formatTimeMs } from "../media";
import { DetectionObject, FrameResult, JobStatus, SampleScene } from "../types";
import { DetectionTimeline } from "./DetectionTimeline";
import { SnowCap } from "./SnowCap";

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
  snowEnabled: boolean;
  snowLevel: number;
  onScoopSnow: () => void;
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

function drawCornerBrackets(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
) {
  const len = Math.max(8, Math.min(18, Math.min(w, h) * 0.24));
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x, y + len);
  ctx.lineTo(x, y);
  ctx.lineTo(x + len, y);
  ctx.moveTo(x + w - len, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + len);
  ctx.moveTo(x, y + h - len);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + len, y + h);
  ctx.moveTo(x + w - len, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w, y + h - len);
  ctx.stroke();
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
  snowEnabled,
  snowLevel,
  onScoopSnow,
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
  const [durationMs, setDurationMs] = useState(0);
  const [showOverlay, setShowOverlay] = useState(true);
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const [failedSamples, setFailedSamples] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setNaturalSize(mediaDimensions);
    setCurrentTimeMs(0);
    setDurationMs(0);
  }, [mediaUrl, mediaDimensions]);

  const seekToTimestamp = useCallback(
    (timestampMs: number) => {
      if (!videoRef.current || mediaType !== "video") {
        return;
      }
      const targetSec = Math.max(0, timestampMs / 1000);
      videoRef.current.currentTime = targetSec;
      setCurrentTimeMs(timestampMs);
      onActiveTimeChange(timestampMs);
    },
    [mediaType, onActiveTimeChange]
  );

  useEffect(() => {
    if (!seekRequest) {
      return;
    }
    seekToTimestamp(seekRequest.timestampMs);
  }, [seekRequest, seekToTimestamp]);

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

      ctx.font = '500 11px "JetBrains Mono", ui-monospace, monospace';
      ctx.textBaseline = "top";
      const occupiedTags: Array<{ x: number; y: number; w: number; h: number }> = [];

      for (const obj of visibleObjects) {
        const x = fit.x + obj.bbox.x * fit.width;
        const y = fit.y + obj.bbox.y * fit.height;
        const w = obj.bbox.width * fit.width;
        const h = obj.bbox.height * fit.height;
        const color = getClassColor(obj.className);

        ctx.fillStyle = `${color}16`;
        ctx.fillRect(x, y, w, h);

        ctx.strokeStyle = `${color}99`;
        ctx.lineWidth = 1.25;
        ctx.strokeRect(x, y, w, h);

        drawCornerBrackets(ctx, x, y, w, h, color);

        const labelText = `${obj.className} · ${Math.round(obj.confidence * 100)}%`;
        const metrics = ctx.measureText(labelText);
        const padX = 7;
        const tagH = 19;
        const tagW = metrics.width + padX * 2;
        const tagX = Math.max(fit.x, Math.min(x, fit.x + fit.width - tagW));
        let tagY = y - tagH - 2 >= fit.y ? y - tagH - 2 : y + 2;

        for (const prev of occupiedTags) {
          const overlapsX = tagX < prev.x + prev.w + 2 && tagX + tagW > prev.x - 2;
          const overlapsY = tagY < prev.y + prev.h + 2 && tagY + tagH > prev.y - 2;
          if (overlapsX && overlapsY) {
            const shifted = prev.y + prev.h + 3;
            if (shifted + tagH <= fit.y + fit.height) {
              tagY = shifted;
            }
          }
        }
        occupiedTags.push({ x: tagX, y: tagY, w: tagW, h: tagH });

        ctx.fillStyle = "rgba(10, 10, 10, 0.88)";
        ctx.fillRect(tagX, tagY, tagW, tagH);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.strokeRect(tagX, tagY, tagW, tagH);

        ctx.fillStyle = "#ffffff";
        ctx.fillText(labelText, tagX + padX, tagY + 4);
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
      if (Number.isFinite(video.duration) && video.duration > 0) {
        setDurationMs(Math.round(video.duration * 1000));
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
      <SnowCap visible={snowEnabled} level={snowLevel} onScoop={onScoopSnow} />
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/10 px-5 py-3.5">
        <div className="min-w-0">
          <h2 className="font-display text-base font-semibold text-[#0a0a0a]">
            Просмотр и разметка объектов
          </h2>
          <p className="mt-0.5 truncate text-xs text-[#525252]">
            {fileName ? (
              <>
                <span className="text-[#0a0a0a]">{fileName}</span>
                {fileSizeBytes > 0 && (
                  <>
                    <span className="mx-1.5 text-black/25">·</span>
                    <span className="font-mono-tabular">{formatBytes(fileSizeBytes)}</span>
                  </>
                )}
                {naturalSize && (
                  <>
                    <span className="mx-1.5 text-black/25">·</span>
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
                    ? "border-[#0a0a0a] bg-[#0a0a0a] text-white"
                    : "border-black/15 bg-transparent text-[#0a0a0a] hover:bg-black/5"
                }`}
              >
                {showOverlay ? "Рамки вкл." : "Рамки выкл."}
              </button>
              <button
                type="button"
                onClick={onReset}
                className="rounded-lg border border-black/15 px-3 py-1.5 text-xs font-medium text-[#0a0a0a] transition-colors hover:bg-black/5 whitespace-nowrap shrink-0 cursor-pointer"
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
        className={`relative flex min-h-[340px] w-full flex-1 flex-col justify-center overflow-hidden sm:min-h-[420px] lg:min-h-[450px] ${
          mediaUrl ? "bg-[#0d0d0d]" : "stage-grid-bg"
        } ${isDragging ? "outline-2 outline-dashed outline-[#0a0a0a] -outline-offset-4" : ""}`}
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
          <div className="panel-reveal flex flex-col items-center justify-between gap-7 p-6 sm:p-9">
            <div className="flex max-w-md flex-col items-center text-center">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-black/15 bg-white text-[#0a0a0a]">
                <Upload className="h-5 w-5" />
              </div>
              <h3 className="font-display text-2xl font-semibold tracking-tight text-[#0a0a0a] text-balance">
                Загрузите изображение или видео для анализа
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#4a4a4a]">
                Перетащите файл в эту область или выберите с устройства. Система проверит формат по содержимому и потоково нанесёт рамки объектов COCO.
              </p>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#0a0a0a] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#262626] cursor-pointer whitespace-nowrap"
              >
                <Upload className="h-4 w-4" />
                Выбрать файл
              </button>
              <div className="mt-3.5 flex items-center gap-3 text-xs text-[#737373]">
                <span className="inline-flex items-center gap-1.5">
                  <ImageIcon className="h-3.5 w-3.5" />
                  JPEG / PNG
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5">
                  <Film className="h-3.5 w-3.5" />
                  MP4 / WebM
                </span>
              </div>
            </div>

            <div className="w-full border-t border-black/10 pt-5">
              <p className="mb-3 text-xs font-medium text-[#525252]">
                Быстрый старт на тестовых сценах
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {SAMPLE_SCENES.map((scene) => (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={() => onSelectSample(scene)}
                    className="group flex flex-col overflow-hidden rounded-xl border border-black/12 bg-white text-left transition-transform duration-200 hover:-translate-y-0.5 hover:border-[#0a0a0a] cursor-pointer"
                  >
                    <div className="relative aspect-video w-full overflow-hidden bg-[#eaeae7]">
                      {failedSamples[scene.id] ? (
                        <div className="flex h-full w-full items-center justify-center text-xs text-[#525252]">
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
                          className="h-full w-full object-cover opacity-95 transition-opacity duration-200 group-hover:opacity-100"
                        />
                      )}
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
                      <span className="pointer-events-none absolute right-2.5 bottom-2.5 inline-flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#0a0a0a] transition-transform duration-200 group-hover:scale-105">
                        <Play className="h-3.5 w-3.5 translate-x-0.5" />
                      </span>
                    </div>
                    <div className="px-3.5 py-2.5">
                      <div className="font-display truncate text-sm font-semibold text-[#0a0a0a]">
                        {scene.title}
                      </div>
                      <div className="mt-0.5 truncate text-[11px] text-[#525252]">
                        {scene.subtitle}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="relative h-full w-full flex-1 bg-[#0d0d0d]">
            {mediaType === "video" ? (
              <video
                ref={videoRef}
                src={mediaUrl}
                controls
                playsInline
                className="h-[340px] w-full object-contain sm:h-[420px] lg:h-[450px]"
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
                className="h-[340px] w-full object-contain sm:h-[420px] lg:h-[450px]"
              />
            )}

            <canvas
              ref={canvasRef}
              className="pointer-events-none absolute inset-0 h-full w-full"
            />

            {status === "error" && errorMessage && (
              <div className="absolute inset-0 flex items-center justify-center bg-white/94 p-6">
                <div className="flex max-w-md flex-col items-center text-center">
                  <AlertCircle className="h-8 w-8 text-[#b91c1c]" />
                  <h3 className="font-display mt-3 text-lg font-semibold text-[#0a0a0a]">
                    Не удалось обработать медиафайл
                  </h3>
                  <p className="mt-1.5 text-sm text-[#4a4a4a]">{errorMessage}</p>
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={onRetry}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#0a0a0a] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#262626] cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Повторить
                    </button>
                    <button
                      type="button"
                      onClick={onReset}
                      className="rounded-lg border border-black/15 px-4 py-2 text-xs font-medium text-[#0a0a0a] transition-colors hover:bg-black/5 cursor-pointer"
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
        <>
          <DetectionTimeline
            frames={frames}
            mediaType={mediaType}
            currentTimeMs={currentTimeMs}
            durationMs={durationMs}
            selectedClass={selectedClass}
            confidenceThreshold={confidenceThreshold}
            onSeek={seekToTimestamp}
          />
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-b-[16px] border-t border-black/10 px-5 py-2.5 text-xs text-[#525252]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-tabular text-[#0a0a0a]">
                Кадр {activeFrame ? activeFrame.frameIndex + 1 : 0}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {formatTimeMs(mediaType === "video" ? currentTimeMs : 0)}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                В кадре:{" "}
                <strong className="font-mono-tabular font-semibold text-[#0a0a0a]">
                  {visibleCount}
                </strong>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span>Порог confidence:</span>
              <span className="font-mono-tabular text-[#0a0a0a]">
                {Math.round(confidenceThreshold * 100)}%
              </span>
              {selectedClass && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular font-medium text-[#0a0a0a]">{selectedClass}</span>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
