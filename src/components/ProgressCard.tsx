import { RotateCcw, Square } from "lucide-react";
import { STATUS_LABELS } from "../constants";
import { JobStatus } from "../types";
import { SnowCap } from "./SnowCap";

interface ProgressCardProps {
  status: JobStatus;
  progress: number;
  processedFrames: number;
  totalFrames: number;
  elapsedMs: number;
  totalDetections: number;
  mediaType: "image" | "video" | null;
  errorMessage: string | null;
  snowEnabled: boolean;
  snowLevel: number;
  onScoopSnow: () => void;
  onCancel: () => void;
  onRetry: () => void;
}

export function ProgressCard({
  status,
  progress,
  processedFrames,
  totalFrames,
  elapsedMs,
  totalDetections,
  mediaType,
  errorMessage,
  snowEnabled,
  snowLevel,
  onScoopSnow,
  onCancel,
  onRetry,
}: ProgressCardProps) {
  const clampedProgress = Math.max(0, Math.min(100, status === "ready" ? 100 : progress));
  const scaleX = clampedProgress / 100;
  const fillClass =
    status === "ready"
      ? "progress-fill progress-fill-done"
      : status === "error"
      ? "progress-fill progress-fill-error"
      : "progress-fill";

  return (
    <section className="bento-card flex flex-col justify-between gap-4">
      <SnowCap visible={snowEnabled} level={snowLevel} onScoop={onScoopSnow} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {status === "processing" && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803d]">
              <span className="live-dot live-dot-active" />
              Live
            </span>
          )}
          <h2 className="font-display text-base font-semibold text-[#0a0a0a]">
            Прогресс обработки
          </h2>
          <span className="text-black/25" aria-hidden="true">
            ·
          </span>
          <span
            className={`text-xs font-medium ${
              status === "error"
                ? "text-[#b91c1c]"
                : status === "ready"
                ? "text-[#15803d]"
                : status === "processing" || status === "uploading"
                ? "text-[#0a0a0a]"
                : "text-[#737373]"
            }`}
          >
            {STATUS_LABELS[status]}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {(status === "uploading" || status === "processing") && (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1.5 rounded-lg border border-black/15 px-3 py-1.5 text-xs font-medium text-[#0a0a0a] transition-colors hover:bg-black/5 cursor-pointer whitespace-nowrap"
            >
              <Square className="h-3 w-3" />
              Остановить
            </button>
          )}
          {(status === "ready" || status === "error") && mediaType && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-lg border border-black/15 px-3 py-1.5 text-xs font-medium text-[#0a0a0a] transition-colors hover:bg-black/5 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3 w-3" />
              Повторить
            </button>
          )}
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between text-xs text-[#525252]">
          <span className="font-mono-tabular">
            Кадры: {processedFrames} / {totalFrames}
          </span>
          <span className="font-mono-tabular font-semibold text-[#0a0a0a]">
            {Math.round(clampedProgress)}%
          </span>
        </div>
        <div className="progress-track" role="progressbar" aria-valuenow={Math.round(clampedProgress)} aria-valuemin={0} aria-valuemax={100}>
          <div className={fillClass} style={{ transform: `scaleX(${scaleX})` }} />
        </div>
        {status === "error" && errorMessage && (
          <p className="mt-2.5 text-xs text-[#b91c1c]">{errorMessage}</p>
        )}
      </div>

      <div className="grid grid-cols-3 gap-3 border-t border-black/10 pt-3.5 text-xs">
        <div>
          <div className="text-[#525252]">Обнаружено</div>
          <div className="font-mono-tabular mt-1 text-base font-semibold text-[#0a0a0a]">
            {totalDetections}
          </div>
        </div>
        <div>
          <div className="text-[#525252]">Время анализа</div>
          <div className="font-mono-tabular mt-1 text-base font-semibold text-[#0a0a0a]">
            {elapsedMs > 0 ? `${(elapsedMs / 1000).toFixed(1)} с` : "—"}
          </div>
        </div>
        <div>
          <div className="text-[#525252]">Источник</div>
          <div className="mt-1 text-base font-semibold text-[#0a0a0a]">
            {mediaType === "video" ? "Видео" : mediaType === "image" ? "Фото" : "—"}
          </div>
        </div>
      </div>
    </section>
  );
}
