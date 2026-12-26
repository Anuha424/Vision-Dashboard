import { useState } from "react";
import { RotateCcw, Snowflake, X } from "lucide-react";

interface SnowmanWorkshopProps {
  snowEnabled: boolean;
  snowCharge: number;
  rolledBalls: number;
  stackedBalls: number;
  onToggleSnow: () => void;
  onGatherSnow: () => void;
  onRollBall: () => void;
  onStackBall: () => void;
  onResetSnowman: () => void;
}

const BALL_COST = 30;
const BALL_LABELS = ["Нижний ком", "Средний ком", "Голова"];

export function SnowmanWorkshop({
  snowEnabled,
  snowCharge,
  rolledBalls,
  stackedBalls,
  onToggleSnow,
  onGatherSnow,
  onRollBall,
  onStackBall,
  onResetSnowman,
}: SnowmanWorkshopProps) {
  const [open, setOpen] = useState(false);
  const [dragOverStage, setDragOverStage] = useState(false);

  const totalCreated = rolledBalls + stackedBalls;
  const canRoll = snowCharge >= BALL_COST && totalCreated < 3;
  const isComplete = stackedBalls >= 3;
  const nextBallLabel = totalCreated < 3 ? BALL_LABELS[totalCreated] : "Все готовы";

  return (
    <div className="fixed right-4 bottom-4 z-40 flex flex-col items-end gap-2.5 sm:right-6 sm:bottom-6">
      {open && (
        <section
          className="panel-reveal w-[300px] max-w-[calc(100vw-2rem)] rounded-2xl border border-black/15 bg-white p-4 shadow-[0_18px_50px_rgba(10,10,10,0.14)]"
          aria-label="Мастерская снеговика"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold leading-tight text-[#0a0a0a]">
                Снеговик
              </h2>
              <p className="mt-0.5 text-[11px] text-[#525252]">
                {isComplete
                  ? "Готов! Снежная композиция собрана"
                  : "Собирайте снег с карточек и лепите круги"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Свернуть окно снеговика"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-black/10 text-[#0a0a0a] transition-colors hover:bg-black/5 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div
            onDragOver={(e) => {
              if (rolledBalls > 0) {
                e.preventDefault();
                setDragOverStage(true);
              }
            }}
            onDragLeave={() => setDragOverStage(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOverStage(false);
              if (rolledBalls > 0 && stackedBalls < 3) {
                onStackBall();
              }
            }}
            onClick={() => {
              if (rolledBalls > 0 && stackedBalls < 3) {
                onStackBall();
              }
            }}
            className={`mt-3 flex h-[178px] w-full flex-col items-center justify-end rounded-xl border transition-colors ${
              dragOverStage
                ? "border-[#0a0a0a] bg-[#eef4fb]"
                : "border-black/10 bg-[#f7f7f5]"
            } ${rolledBalls > 0 ? "cursor-pointer" : ""}`}
          >
            <svg viewBox="0 0 220 176" className="h-full w-full" aria-hidden="true">
              <ellipse cx="110" cy="160" rx="76" ry="8" fill="#e6eef7" />

              {stackedBalls === 0 && (
                <text
                  x="110"
                  y="98"
                  textAnchor="middle"
                  fill="#737373"
                  fontSize="11"
                  fontFamily="Manrope, sans-serif"
                >
                  {rolledBalls > 0 ? "Нажмите или перетащите ком сюда" : "Слепите 3 снежных круга"}
                </text>
              )}

              {stackedBalls >= 1 && (
                <g className="snowball-pop">
                  <circle cx="110" cy="128" r="34" fill="#ffffff" stroke="#0a0a0a" strokeWidth="1.6" />
                  <circle cx="110" cy="122" r="2.2" fill="#0a0a0a" />
                  <circle cx="110" cy="134" r="2.2" fill="#0a0a0a" />
                </g>
              )}

              {stackedBalls >= 2 && (
                <g className="snowball-pop">
                  <path d="M87,88 L56,66 M56,66 L48,58 M56,66 L50,74" stroke="#0a0a0a" strokeWidth="2.2" strokeLinecap="round" fill="none" />
                  <path d="M133,88 L164,66 M164,66 L172,58 M164,66 L170,74" stroke="#0a0a0a" strokeWidth="2.2" strokeLinecap="round" fill="none" />
                  <circle cx="110" cy="86" r="25" fill="#ffffff" stroke="#0a0a0a" strokeWidth="1.6" />
                  <circle cx="110" cy="82" r="2" fill="#0a0a0a" />
                  <circle cx="110" cy="92" r="2" fill="#0a0a0a" />
                </g>
              )}

              {stackedBalls >= 3 && (
                <g className="snowball-pop">
                  <path d="M92,66 Q110,73 128,66 L126,72 Q110,78 94,72 Z" fill="#0a0a0a" />
                  <path d="M118,70 L124,90 L116,92 L112,73 Z" fill="#262626" />
                  <circle cx="110" cy="51" r="18" fill="#ffffff" stroke="#0a0a0a" strokeWidth="1.6" />
                  <circle cx="104" cy="47" r="1.9" fill="#0a0a0a" />
                  <circle cx="116" cy="47" r="1.9" fill="#0a0a0a" />
                  <polygon points="110,51 124,54 110,56" fill="#ea580c" />
                  <path d="M104,59 Q110,63 116,59" fill="none" stroke="#0a0a0a" strokeWidth="1.4" strokeLinecap="round" />
                  <rect x="92" y="34" width="36" height="4" rx="2" fill="#0a0a0a" />
                  <rect x="99" y="16" width="22" height="19" rx="2" fill="#0a0a0a" />
                  <line x1="99" y1="30" x2="121" y2="30" stroke="#ffffff" strokeWidth="2" />
                </g>
              )}
            </svg>
          </div>

          <div className="mt-3">
            <div className="mb-1.5 flex items-center justify-between text-[11px]">
              <span className="text-[#4a4a4a]">Запас снега</span>
              <span className="font-mono-tabular font-semibold text-[#0a0a0a]">
                {Math.round(snowCharge)}% · {stackedBalls}/3
              </span>
            </div>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{ transform: `scaleX(${Math.min(1, snowCharge / 100)})` }}
              />
            </div>
          </div>

          {rolledBalls > 0 && (
            <div className="mt-3 flex items-center justify-center gap-3 rounded-xl border border-dashed border-black/15 bg-[#f7f7f5] px-3 py-2.5">
              {Array.from({ length: rolledBalls }).map((_, idx) => {
                const size = idx === 0 && stackedBalls === 0 ? 34 : stackedBalls + idx === 1 ? 28 : 22;
                return (
                  <button
                    key={`ball-${idx}`}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/plain", "snowball");
                    }}
                    onClick={onStackBall}
                    title="Поставить круг на снеговика"
                    className="snowball-pop rounded-full border border-[#0a0a0a]/65 bg-white transition-transform hover:scale-110 cursor-grab active:cursor-grabbing"
                    style={{ width: size, height: size }}
                  />
                );
              })}
              <span className="text-[11px] text-[#525252]">Нажмите для установки</span>
            </div>
          )}

          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onGatherSnow}
              className="rounded-lg border border-black/15 px-3 py-2 text-xs font-medium text-[#0a0a0a] transition-colors hover:bg-black/5 cursor-pointer whitespace-nowrap"
            >
              Набрать снег
            </button>
            <button
              type="button"
              onClick={onRollBall}
              disabled={!canRoll}
              className="rounded-lg bg-[#0a0a0a] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#262626] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
            >
              {totalCreated < 3 ? `Слепить (${BALL_COST}%)` : "Готово"}
            </button>
          </div>

          <div className="mt-2 flex items-center justify-between text-[11px] text-[#737373]">
            <span>Следующий: {nextBallLabel}</span>
            {(rolledBalls > 0 || stackedBalls > 0) && (
              <button
                type="button"
                onClick={onResetSnowman}
                className="inline-flex items-center gap-1 font-medium text-[#0a0a0a] hover:underline cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                Заново
              </button>
            )}
          </div>
        </section>
      )}

      <div className="flex items-center gap-2 rounded-full border border-black/15 bg-white/95 p-1.5 shadow-[0_10px_30px_rgba(10,10,10,0.1)] backdrop-blur-md">
        <button
          type="button"
          onClick={onToggleSnow}
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
            snowEnabled
              ? "bg-[#efefef] text-[#0a0a0a]"
              : "bg-transparent text-[#737373] hover:text-[#0a0a0a]"
          }`}
        >
          <Snowflake className="h-3.5 w-3.5" />
          {snowEnabled ? "Снег вкл." : "Снег выкл."}
        </button>

        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#0a0a0a] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#262626] cursor-pointer whitespace-nowrap"
        >
          <span>Снеговик</span>
          <span className="font-mono-tabular opacity-75">{stackedBalls}/3</span>
        </button>
      </div>
    </div>
  );
}
