import { RefreshCw } from "lucide-react";
import { formatBytes } from "../media";
import { HealthStatus } from "../types";

interface SystemStatusCardProps {
  health: HealthStatus | null;
  loading: boolean;
  confidenceThreshold: number;
  onConfidenceChange: (value: number) => void;
  onRefresh: () => void;
}

export function SystemStatusCard({
  health,
  loading,
  confidenceThreshold,
  onConfidenceChange,
  onRefresh,
}: SystemStatusCardProps) {
  const statusText = !health
    ? "Проверка..."
    : health.status === "ok"
    ? "Доступен"
    : health.status === "unconfigured"
    ? "Не настроен ключ"
    : "Недоступен";

  const statusColor = !health
    ? "text-slate-400"
    : health.status === "ok"
    ? "text-emerald-400"
    : health.status === "unconfigured"
    ? "text-amber-400"
    : "text-red-400";

  return (
    <section className="bento-card flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Статус системы
          </h2>
          <p className={`mt-0.5 text-xs font-medium ${statusColor}`}>
            {statusText}
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label="Обновить статус сервера"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-slate-300 transition-colors hover:bg-white/5 hover:text-slate-100 disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-white/10 pt-3 text-xs">
        <div>
          <dt className="text-slate-400">Движок</dt>
          <dd className="mt-0.5 truncate font-medium text-slate-100">
            {health?.engine ?? "—"}
          </dd>
        </div>
        <div>
          <dt className="text-slate-400">Отклик API</dt>
          <dd className="font-mono-tabular mt-0.5 font-medium text-slate-100">
            {health?.latencyMs ? `${health.latencyMs} мс` : "—"}
          </dd>
        </div>
        <div>
          <dt className="text-slate-400">Лимит файла</dt>
          <dd className="font-mono-tabular mt-0.5 font-medium text-slate-100">
            {health?.maxUploadBytes ? formatBytes(health.maxUploadBytes) : "25 МБ"}
          </dd>
        </div>
        <div>
          <dt className="text-slate-400">Проверок за сессию</dt>
          <dd className="font-mono-tabular mt-0.5 font-medium text-slate-100">
            {health ? health.completedChecks : "—"}
          </dd>
        </div>
      </dl>

      <div className="border-t border-white/10 pt-3.5">
        <div className="mb-2 flex items-center justify-between text-xs">
          <label htmlFor="confidence-range" className="text-slate-300 font-medium">
            Минимальный confidence
          </label>
          <span className="font-mono-tabular font-semibold text-slate-100">
            {Math.round(confidenceThreshold * 100)}%
          </span>
        </div>
        <input
          id="confidence-range"
          type="range"
          min={10}
          max={95}
          step={5}
          value={Math.round(confidenceThreshold * 100)}
          onChange={(e) => onConfidenceChange(Number(e.target.value) / 100)}
          className="confidence-slider"
        />
        <div className="mt-1.5 flex justify-between text-[11px] font-mono-tabular text-slate-500">
          <span>10%</span>
          <span>50%</span>
          <span>95%</span>
        </div>
      </div>
    </section>
  );
}
