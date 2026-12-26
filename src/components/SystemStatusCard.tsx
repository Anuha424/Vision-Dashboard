import { RefreshCw } from "lucide-react";
import { formatBytes } from "../media";
import { HealthStatus } from "../types";
import { SnowCap } from "./SnowCap";

interface SystemStatusCardProps {
  health: HealthStatus | null;
  loading: boolean;
  confidenceThreshold: number;
  snowEnabled: boolean;
  snowLevel: number;
  onScoopSnow: () => void;
  onConfidenceChange: (value: number) => void;
  onRefresh: () => void;
}

export function SystemStatusCard({
  health,
  loading,
  confidenceThreshold,
  snowEnabled,
  snowLevel,
  onScoopSnow,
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
    ? "text-[#737373]"
    : health.status === "ok"
    ? "text-[#15803d]"
    : health.status === "unconfigured"
    ? "text-[#b45309]"
    : "text-[#b91c1c]";

  return (
    <section className="bento-card flex flex-col gap-4">
      <SnowCap visible={snowEnabled} level={snowLevel} onScoop={onScoopSnow} />
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-semibold text-[#0a0a0a]">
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
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-black/15 text-[#0a0a0a] transition-colors hover:bg-black/5 disabled:opacity-45 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-black/10 pt-3 text-xs">
        <div>
          <dt className="text-[#525252]">Движок</dt>
          <dd className="mt-0.5 truncate font-medium text-[#0a0a0a]">
            {health?.engine ?? "—"}
          </dd>
        </div>
        <div>
          <dt className="text-[#525252]">Отклик API</dt>
          <dd className="font-mono-tabular mt-0.5 font-medium text-[#0a0a0a]">
            {health?.latencyMs ? `${health.latencyMs} мс` : "—"}
          </dd>
        </div>
        <div>
          <dt className="text-[#525252]">Лимит файла</dt>
          <dd className="font-mono-tabular mt-0.5 font-medium text-[#0a0a0a]">
            {health?.maxUploadBytes ? formatBytes(health.maxUploadBytes) : "25 МБ"}
          </dd>
        </div>
        <div>
          <dt className="text-[#525252]">Проверок за сессию</dt>
          <dd className="font-mono-tabular mt-0.5 font-medium text-[#0a0a0a]">
            {health ? health.completedChecks : "—"}
          </dd>
        </div>
      </dl>

      <div className="border-t border-black/10 pt-3.5">
        <div className="mb-2 flex items-center justify-between text-xs">
          <label htmlFor="confidence-range" className="font-medium text-[#0a0a0a]">
            Минимальный confidence
          </label>
          <span className="font-mono-tabular font-semibold text-[#0a0a0a]">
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
        <div className="mt-1.5 flex justify-between text-[11px] font-mono-tabular text-[#737373]">
          <span>10%</span>
          <span>50%</span>
          <span>95%</span>
        </div>
      </div>
    </section>
  );
}
