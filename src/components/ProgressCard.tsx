import { RotateCcw, Square } from "lucide-react";
import { STATUS_LABELS } from "../constants";
import { JobStatus } from "../types";

interface ProgressCardProps {
  status: JobStatus;
  progress: number;
  processedFrames: number;
  totalFrames: number;
  elapsedMs: number;
  totalDetections: number;
  mediaType: "image" | "video" | null;
  errorMessage: string | null;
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {status === "processing" && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
              <span className="live-dot live-dot-active" />
              Live
            </span>
          )}
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Прогресс обработки
          </h2>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span
            className={`text-xs font-medium ${
              status === "error"
                ? "text-red-400"
                : status === "ready"
                ? "text-emerald-400"
                : status === "processing" || status === "uploading"
                ? "text-blue-400"
                : "text-slate-400"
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/5 cursor-pointer whitespace-nowrap"
            >
              <Square className="h-3 w-3" />
              Остановить
            </button>
          )}
          {(status === "ready" || status === "error") && mediaType && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/5 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3 w-3" />
              Повторить
            </button>
          )}
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
          <span className="font-mono-tabular">
            Кадры: {processedFrames} / {totalFrames}
          </span>
          <span className="font-mono-tabular font-semibold text-slate-100">
            {Math.round(clampedProgress)}%
          </span>
        </div>
        <div className="progress-track" role="progressbar" aria-valuenow={Math.round(clampedProgress)} aria-valuemin={0} aria-valuemax={100}>
          <div className={fillClass} style={{ transform: `scaleX(${scaleX})` }} />
        </div>
        {status === "error" && errorMessage && (
          <p className="mt-2.5 text-xs text-red-400">{errorMessage}</p>
        )}
      </div>

      <div className="grid grid-cols-3 gap-3 border-t border-white/10 pt-3.5 text-xs">
        <div>
          <div className="text-slate-400">Обнаружено</div>
          <div className="font-mono-tabular mt-1 text-base font-semibold text-slate-100">
            {totalDetections}
          </div>
        </div>
        <div>
          <div className="text-slate-400">Время анализа</div>
          <div className="font-mono-tabular mt-1 text-base font-semibold text-slate-100">
            {elapsedMs > 0 ? `${(elapsedMs / 1000).toFixed(1)} с` : "—"}
          </div>
        </div>
        <div>
          <div className="text-slate-400">Источник</div>
          <div className="mt-1 text-base font-semibold text-slate-100">
            {mediaType === "video" ? "Видео" : mediaType === "image" ? "Фото" : "—"}
          </div>
        </div>
      </div>
    </section>
  );
}
