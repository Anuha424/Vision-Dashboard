import { useMemo, useState } from "react";
import { getClassColor } from "../constants";
import { formatTimeMs } from "../media";
import { FrameResult } from "../types";

interface DetectionTimelineProps {
  frames: FrameResult[];
  mediaType: "image" | "video" | null;
  currentTimeMs: number;
  durationMs: number;
  selectedClass: string | null;
  confidenceThreshold: number;
  onSeek: (timestampMs: number) => void;
}

const CONF_BUCKETS = [
  { label: "0–40%", min: 0, max: 0.4 },
  { label: "40–55%", min: 0.4, max: 0.55 },
  { label: "55–70%", min: 0.55, max: 0.7 },
  { label: "70–85%", min: 0.7, max: 0.85 },
  { label: "85–100%", min: 0.85, max: 1.01 },
];

export function DetectionTimeline({
  frames,
  mediaType,
  currentTimeMs,
  durationMs,
  selectedClass,
  confidenceThreshold,
  onSeek,
}: DetectionTimelineProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const barColor = selectedClass ? getClassColor(selectedClass) : "#0a0a0a";

  const frameMetrics = useMemo(() => {
    const sorted = [...frames].sort((a, b) => a.timestampMs - b.timestampMs);
    const items = sorted.map((frame) => {
      const count = frame.objects.filter(
        (obj) =>
          obj.confidence >= confidenceThreshold &&
          (!selectedClass || obj.className === selectedClass)
      ).length;
      return {
        frameIndex: frame.frameIndex,
        timestampMs: frame.timestampMs,
        count,
      };
    });
    const maxCount = Math.max(1, ...items.map((item) => item.count));
    return { items, maxCount };
  }, [frames, confidenceThreshold, selectedClass]);

  const bucketMetrics = useMemo(() => {
    const objects = frames.flatMap((frame) =>
      frame.objects.filter(
        (obj) =>
          obj.confidence >= confidenceThreshold &&
          (!selectedClass || obj.className === selectedClass)
      )
    );
    const buckets = CONF_BUCKETS.map((bucket) => ({
      label: bucket.label,
      count: objects.filter((obj) => obj.confidence >= bucket.min && obj.confidence < bucket.max).length,
    }));
    const maxCount = Math.max(1, ...buckets.map((bucket) => bucket.count));
    return { buckets, maxCount, total: objects.length };
  }, [frames, confidenceThreshold, selectedClass]);

  if (frames.length === 0) {
    return (
      <div className="border-t border-black/10 bg-[#fafaf8] px-5 py-3">
        <div className="flex items-center justify-between text-[11px] text-[#737373]">
          <span>{mediaType === "video" ? "Таймлайн детекций" : "Распределение уверенности"}</span>
          <span>Появится после анализа первого кадра</span>
        </div>
      </div>
    );
  }

  if (mediaType === "image") {
    return (
      <div className="border-t border-black/10 bg-[#fafaf8] px-5 py-3.5">
        <div className="mb-2.5 flex items-center justify-between gap-2 text-[11px]">
          <span className="font-medium text-[#0a0a0a]">Распределение уверенности объектов</span>
          <span className="font-mono-tabular text-[#525252]">
            Всего: {bucketMetrics.total}
            {selectedClass ? ` · ${selectedClass}` : ""}
          </span>
        </div>
        <div className="grid grid-cols-5 gap-2">
          {bucketMetrics.buckets.map((bucket) => {
            const ratio = bucket.count === 0 ? 0.08 : Math.max(0.16, bucket.count / bucketMetrics.maxCount);
            return (
              <div key={bucket.label} className="flex flex-col gap-1.5">
                <div className="flex h-10 items-end overflow-hidden rounded-md bg-black/[0.04] px-1 pt-1">
                  <div
                    className="timeline-bar h-full w-full rounded-t-sm"
                    style={{
                      backgroundColor: bucket.count === 0 ? "rgba(10,10,10,0.12)" : barColor,
                      opacity: bucket.count === 0 ? 0.5 : 0.9,
                      transform: `scaleY(${ratio})`,
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono-tabular text-[#525252]">
                  <span>{bucket.label}</span>
                  <span className="font-semibold text-[#0a0a0a]">{bucket.count}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const effectiveDuration = Math.max(
    durationMs,
    frameMetrics.items[frameMetrics.items.length - 1]?.timestampMs || 1
  );
  const playheadPct = Math.max(0, Math.min(100, (currentTimeMs / effectiveDuration) * 100));
  const hovered = hoveredIdx !== null ? frameMetrics.items[hoveredIdx] : null;

  return (
    <div className="border-t border-black/10 bg-[#fafaf8] px-5 py-3.5">
      <div className="mb-2 flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2">
          <span className="font-medium text-[#0a0a0a]">Таймлайн детекций</span>
          <span className="text-black/25" aria-hidden="true">·</span>
          <span className="text-[#525252]">
            {hovered
              ? `Кадр #${hovered.frameIndex + 1} · ${formatTimeMs(hovered.timestampMs)} · объектов: ${hovered.count}`
              : "нажмите на столбик для перемотки"}
          </span>
        </div>
        <span className="font-mono-tabular text-[#525252] shrink-0">
          {formatTimeMs(currentTimeMs)} / {formatTimeMs(effectiveDuration)}
        </span>
      </div>

      <div className="relative h-12 w-full rounded-lg border border-black/10 bg-white px-2 py-1.5">
        <div className="relative flex h-full w-full items-end gap-1.5">
          {frameMetrics.items.map((item, idx) => {
            const ratio = item.count === 0 ? 0.1 : Math.max(0.18, item.count / frameMetrics.maxCount);
            const isHovered = hoveredIdx === idx;
            return (
              <button
                key={`${item.frameIndex}-${item.timestampMs}`}
                type="button"
                onClick={() => onSeek(item.timestampMs)}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onFocus={() => setHoveredIdx(idx)}
                onBlur={() => setHoveredIdx(null)}
                aria-label={`Перейти к кадру ${item.frameIndex + 1}, ${formatTimeMs(item.timestampMs)}, объектов: ${item.count}`}
                className="flex h-full flex-1 items-end justify-center cursor-pointer focus:outline-none"
              >
                <span
                  className="timeline-bar block h-full w-full max-w-[36px] rounded-t-[4px]"
                  style={{
                    backgroundColor: item.count === 0 ? "rgba(10,10,10,0.14)" : barColor,
                    opacity: isHovered ? 1 : item.count === 0 ? 0.45 : 0.82,
                    transform: `scaleY(${ratio})`,
                  }}
                />
              </button>
            );
          })}

          <div
            className="timeline-playhead pointer-events-none absolute top-0 bottom-0 left-0 w-[2px] rounded-full bg-[#0a0a0a]"
            style={{
              left: `${playheadPct}%`,
              transform: "translateX(-50%)",
            }}
          />
        </div>
      </div>
    </div>
  );
}
