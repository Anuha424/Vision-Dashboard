import { getClassColor } from "../constants";

interface ClassCountersCardProps {
  counts: Array<{ className: string; count: number }>;
  totalObjects: number;
  selectedClass: string | null;
  onSelectClass: (className: string | null) => void;
}

export function ClassCountersCard({
  counts,
  totalObjects,
  selectedClass,
  onSelectClass,
}: ClassCountersCardProps) {
  const maxCount = counts.length > 0 ? counts[0].count : 1;

  return (
    <section className="bento-card flex flex-col">
      <div className="flex items-center justify-between gap-2 pb-3">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Классы объектов
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Всего:{" "}
            <span className="font-mono-tabular font-semibold text-slate-200">
              {totalObjects}
            </span>
            <span className="mx-1.5 text-slate-600">·</span>
            COCO-метки
          </p>
        </div>

        {selectedClass && (
          <button
            type="button"
            onClick={() => onSelectClass(null)}
            className="rounded-lg border border-white/10 px-2.5 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Сбросить
          </button>
        )}
      </div>

      <div className="border-t border-white/10 pt-3 flex-1">
        {counts.length === 0 ? (
          <div className="flex min-h-[150px] flex-col items-center justify-center text-center text-xs text-slate-500">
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
                      isSelected ? "bg-white/10" : "hover:bg-white/[0.04]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-[3px] shrink-0"
                          style={{ backgroundColor: color }}
                        />
                        <span className="font-mono-tabular truncate font-medium text-slate-100">
                          {item.className}
                        </span>
                      </span>
                      <span className="font-mono-tabular shrink-0 font-semibold text-slate-200">
                        {item.count}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                      <div
                        className="h-full w-full origin-left rounded-full transition-transform duration-300"
                        style={{
                          backgroundColor: color,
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
