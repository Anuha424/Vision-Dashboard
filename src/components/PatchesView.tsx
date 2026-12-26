import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Check, Copy, FileText, RefreshCw } from "lucide-react";
import { fetchPatches } from "../api";
import { SnowCap } from "./SnowCap";

interface PatchItem {
  category: string;
  text: string;
}

interface PatchRelease {
  date: string;
  version: string;
  title: string;
  items: PatchItem[];
}

interface PatchesViewProps {
  snowEnabled: boolean;
  snowLevel: number;
  onScoopSnow: () => void;
}

function parsePatches(raw: string): PatchRelease[] {
  const lines = raw.split(/\r?\n/);
  const releases: PatchRelease[] = [];
  let current: PatchRelease | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }
    const headerMatch = /^\[([^\]]+)\]\s+(\S+)(?:\s+[—-]\s+(.+))?$/.exec(line);
    if (headerMatch) {
      current = {
        date: headerMatch[1].trim(),
        version: headerMatch[2].trim(),
        title: (headerMatch[3] || "Обновление").trim(),
        items: [],
      };
      releases.push(current);
      continue;
    }
    if (current && line.startsWith("-")) {
      const cleaned = line.slice(1).trim();
      const colonIdx = cleaned.indexOf(":");
      if (colonIdx > 0 && colonIdx < 28) {
        current.items.push({
          category: cleaned.slice(0, colonIdx).trim(),
          text: cleaned.slice(colonIdx + 1).trim(),
        });
      } else {
        current.items.push({
          category: "Изменение",
          text: cleaned,
        });
      }
    }
  }

  return releases;
}

export function PatchesView({ snowEnabled, snowLevel, onScoopSnow }: PatchesViewProps) {
  const [rawContent, setRawContent] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"structured" | "raw">("structured");
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const text = await fetchPatches();
      setRawContent(text);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка загрузки PATCHS.TXT.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const releases = useMemo(() => parsePatches(rawContent), [rawContent]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(rawContent);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="panel-reveal bento-card flex flex-col gap-5">
      <SnowCap visible={snowEnabled} level={snowLevel} onScoop={onScoopSnow} />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-black/15 bg-[#f7f7f5] text-[#0a0a0a] shrink-0">
            <FileText className="h-4 w-4" />
          </div>
          <div>
            <h1 className="font-display text-xl font-semibold text-[#0a0a0a]">
              PATCHS.TXT
            </h1>
            <p className="mt-0.5 text-xs text-[#525252]">
              История патчей и обновлений проекта
              <span className="mx-1.5 text-black/25">·</span>
              <span className="font-mono-tabular">Релизов: {releases.length}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 rounded-lg border border-black/10 bg-[#f6f6f4] p-1">
            <button
              type="button"
              onClick={() => setViewMode("structured")}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === "structured"
                  ? "bg-[#0a0a0a] text-white"
                  : "text-[#525252] hover:text-[#0a0a0a]"
              }`}
            >
              Структурировано
            </button>
            <button
              type="button"
              onClick={() => setViewMode("raw")}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === "raw"
                  ? "bg-[#0a0a0a] text-white"
                  : "text-[#525252] hover:text-[#0a0a0a]"
              }`}
            >
              Исходный текст
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            disabled={!rawContent}
            className="inline-flex items-center gap-1.5 rounded-lg border border-black/15 px-3 py-2 text-xs font-medium text-[#0a0a0a] transition-colors hover:bg-black/5 disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#15803d]" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Скопировано" : "Копировать"}
          </button>

          <button
            type="button"
            onClick={load}
            disabled={loading}
            aria-label="Обновить PATCHS.TXT"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-black/15 text-[#0a0a0a] transition-colors hover:bg-black/5 disabled:opacity-40 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      <div className="border-t border-black/10 pt-5">
        {loading ? (
          <div className="flex flex-col gap-3">
            <div className="h-5 w-48 rounded bg-black/[0.06]" />
            <div className="h-4 w-full rounded bg-black/[0.04]" />
            <div className="h-4 w-5/6 rounded bg-black/[0.04]" />
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
            <AlertCircle className="h-7 w-7 text-[#b91c1c]" />
            <p className="text-sm text-[#4a4a4a]">{error}</p>
            <button
              type="button"
              onClick={load}
              className="rounded-lg bg-[#0a0a0a] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#262626] cursor-pointer"
            >
              Повторить
            </button>
          </div>
        ) : viewMode === "raw" ? (
          <pre className="custom-scrollbar max-h-[520px] overflow-auto rounded-xl border border-black/10 bg-[#f7f7f5] p-5 font-mono-tabular text-xs leading-relaxed text-[#0a0a0a] whitespace-pre-wrap">
            {rawContent}
          </pre>
        ) : releases.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#737373]">
            В файле PATCHS.TXT пока нет записей.
          </p>
        ) : (
          <div className="flex flex-col gap-7">
            {releases.map((release, idx) => (
              <article
                key={`${release.date}-${release.version}`}
                className={idx > 0 ? "border-t border-black/10 pt-6" : ""}
              >
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <span className="font-mono-tabular text-xs font-semibold text-[#0a0a0a]">
                    {release.version}
                  </span>
                  <span className="text-black/25" aria-hidden="true">·</span>
                  <time className="font-mono-tabular text-xs text-[#525252]">
                    {release.date}
                  </time>
                  <span className="text-black/25" aria-hidden="true">·</span>
                  <h2 className="font-display text-lg font-semibold text-[#0a0a0a]">
                    {release.title}
                  </h2>
                </div>

                <ul className="mt-4 flex flex-col gap-2.5">
                  {release.items.map((item, itemIdx) => (
                    <li
                      key={`${release.version}-${itemIdx}`}
                      className="grid grid-cols-1 gap-1 text-sm leading-relaxed sm:grid-cols-[150px_1fr] sm:gap-4"
                    >
                      <span className="font-semibold text-[#0a0a0a]">
                        {item.category}
                      </span>
                      <span className="text-[#4a4a4a]">
                        {item.text}
                      </span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
