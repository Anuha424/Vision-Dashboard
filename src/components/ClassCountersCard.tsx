import { getClassColor } from "../constants";
import { SnowCap } from "./SnowCap";

interface ClassCountersCardProps {
  counts: Array<{ className: string; count: number }>;
  totalObjects: number;
  selectedClass: string | null;
  snowEnabled: boolean;
  snowLevel: number;
  onScoopSnow: () => void;
  onSelectClass: (className: string | null) => void;
}

export function ClassCountersCard({
  counts,
  totalObjects,
  selectedClass,
  snowEnabled,
  snowLevel,
  onScoopSnow,
  onSelectClass,
}: ClassCountersCardProps) {
  const maxCount = counts.length > 0 ? counts[0].count : 1;

  return (
    <section className="bento-card flex flex-col">
      <SnowCap visible={snowEnabled} level={snowLevel} onScoop={onScoopSnow} />
      <div className="flex items-center justify-between gap-2 pb-3">
        <div>
          <h2 className="font-display text-base font-semibold text-[#0a0a0a]">
            Классы объектов
          </h2>
          <p className="mt-0.5 text-xs text-[#525252]">
            Всего:{" "}
            <span className="font-mono-tabular font-semibold text-[#0a0a0a]">
              {totalObjects}
            </span>
            <span className="mx-1.5 text-black/25">·</span>
            COCO-метки
          </p>
        </div>

        {selectedClass && (
          <button
            type="button"
            onClick={() => onSelectClass(null)}
            className="rounded-lg border border-black/15 px-2.5 py-1 text-xs font-medium text-[#0a0a0a] transition-colors hover:bg-black/5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Сбросить
          </button>
        )}
      </div>

      <div className="border-t border-black/10 pt-3 flex-1">
        {counts.length === 0 ? (
          <div className="flex min-h-[140px] flex-col items-center justify-center text-center text-xs text-[#737373]">
            После анализа здесь появятся счётчики распознанных классов.
          </div>
        ) : (
          <ul className="custom-scrollbar flex max-h-[250px] flex-col gap-1 overflow-y-auto pr-1">
            {counts.map((item) => {
              const color = getClassColor(item.className);
              const ratio = Math.max(0.04, item.count / maxCount);
              const isSelected = selectedClass === item.className;

              return (
                <li key={item.className}>
                  <button
                    type="button"
                    onClick={() => onSelectClass(isSelected ? null : item.className)}
                    className={`w-full rounded-lg px-2.5 py-2 text-left transition-colors cursor-pointer ${
                      isSelected ? "bg-black/[0.08]" : "hover:bg-black/[0.04]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-[3px] shrink-0"
                          style={{ backgroundColor: color }}
                        />
                        <span className="font-mono-tabular truncate font-medium text-[#0a0a0a]">
                          {item.className}
                        </span>
                      </span>
                      <span className="font-mono-tabular shrink-0 font-semibold text-[#0a0a0a]">
                        {item.count}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.07]">
                      <div
                        className="h-full w-full origin-left rounded-full transition-transform duration-300"
                        style={{
                          backgroundColor: isSelected ? "#0a0a0a" : color,
                          transform: `scaleX(${ratio})`,
                        }}
                      />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
