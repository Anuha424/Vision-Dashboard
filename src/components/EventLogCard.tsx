import { useState } from "react";
import { getClassColor } from "../constants";
import { formatTimeMs } from "../media";
import { LogEntry } from "../types";
import { SnowCap } from "./SnowCap";

interface EventLogCardProps {
  entries: LogEntry[];
  selectedClass: string | null;
  confidenceThreshold: number;
  mediaType: "image" | "video" | null;
  snowEnabled: boolean;
  snowLevel: number;
  onScoopSnow: () => void;
  onJumpToTime: (timestampMs: number) => void;
  onSelectClass: (className: string | null) => void;
}

export function EventLogCard({
  entries,
  selectedClass,
  confidenceThreshold,
  mediaType,
  snowEnabled,
  snowLevel,
  onScoopSnow,
  onJumpToTime,
  onSelectClass,
}: EventLogCardProps) {
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();

  const filtered = entries.filter((entry) => {
    if (entry.confidence < confidenceThreshold) {
      return false;
    }
    if (selectedClass && entry.className !== selectedClass) {
      return false;
    }
    if (query && !entry.className.toLowerCase().includes(query)) {
      return false;
    }
    return true;
  });

  return (
    <section className="bento-card flex flex-col">
      <SnowCap visible={snowEnabled} level={snowLevel} onScoop={onScoopSnow} />
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
        <div>
          <h2 className="font-display text-base font-semibold text-[#0a0a0a]">
            Живой лог событий
          </h2>
          <p className="mt-0.5 text-xs text-[#525252]">
            Показано:{" "}
            <span className="font-mono-tabular font-semibold text-[#0a0a0a]">
              {filtered.length}
            </span>
            <span className="mx-1.5 text-black/25">·</span>
            из {entries.length}
            {mediaType === "video" && " · нажмите на строку для перемотки"}
          </p>
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Фильтр по классу..."
          aria-label="Фильтр по классу объекта"
          className="h-9 w-full rounded-lg border border-black/15 bg-[#f7f7f5] px-3 text-xs text-[#0a0a0a] placeholder-[#737373] outline-none transition-colors focus:border-[#0a0a0a] sm:w-48"
        />
      </div>

      <div className="custom-scrollbar max-h-[300px] overflow-x-auto overflow-y-auto border-t border-black/10">
        {filtered.length === 0 ? (
          <div className="flex min-h-[140px] items-center justify-center p-4 text-center text-xs text-[#737373]">
            {entries.length === 0
              ? "События распознавания будут появляться здесь по мере обработки кадров."
              : "Нет событий, подходящих под текущие фильтры."}
          </div>
        ) : (
          <table className="w-full min-w-[440px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-black/10 text-[#525252]">
                <th className="py-2.5 pr-3 font-medium">Время</th>
                <th className="px-3 py-2.5 font-medium">Кадр</th>
                <th className="px-3 py-2.5 font-medium">Класс COCO</th>
                <th className="px-3 py-2.5 text-right font-medium">Confidence</th>
                <th className="py-2.5 pl-3 text-right font-medium">BBox (x, y, w, h)</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, 120).map((entry) => {
                const color = getClassColor(entry.className);
                return (
                  <tr
                    key={entry.id}
                    onClick={() => {
                      if (mediaType === "video") {
                        onJumpToTime(entry.timestampMs);
                      } else {
                        onSelectClass(selectedClass === entry.className ? null : entry.className);
                      }
                    }}
                    className="log-row-enter cursor-pointer border-b border-black/[0.06] transition-colors hover:bg-black/[0.035]"
                  >
                    <td className="font-mono-tabular py-2.5 pr-3 text-[#4a4a4a]">
                      {formatTimeMs(entry.timestampMs)}
                    </td>
                    <td className="font-mono-tabular px-3 py-2.5 text-[#737373]">
                      #{entry.frameIndex + 1}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="inline-flex items-center gap-2 font-mono-tabular font-medium text-[#0a0a0a]">
                        <span
                          className="h-2 w-2 rounded-[2px] shrink-0"
                          style={{ backgroundColor: color }}
                        />
                        {entry.className}
                      </span>
                    </td>
                    <td className="font-mono-tabular px-3 py-2.5 text-right text-[#0a0a0a]">
                      {Math.round(entry.confidence * 100)}%
                    </td>
                    <td className="font-mono-tabular py-2.5 pl-3 text-right text-[#737373]">
                      {entry.bbox.x.toFixed(2)}, {entry.bbox.y.toFixed(2)},{" "}
                      {entry.bbox.width.toFixed(2)}, {entry.bbox.height.toFixed(2)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
