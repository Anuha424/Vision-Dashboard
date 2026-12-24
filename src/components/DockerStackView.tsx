import { Check, Copy, Server, Terminal } from "lucide-react";
import { useState } from "react";

const STACK_MODULES = [
  {
    name: "Proto контракт",
    path: "/proto/vision.proto",
    stack: "Protocol Buffers v3",
    description: "Описание gRPC-сервиса VisionService и потокового RPC AnalyzeMedia.",
  },
  {
    name: "Go Gateway",
    path: "/gateway",
    stack: "Go net/http · gRPC client",
    description: "Проверка MIME по сигнатурам, защита от path traversal, общий volume, SSE-стрим в браузер и тесты.",
  },
  {
    name: "Python ML-сервис",
    path: "/ml",
    stack: "Python · grpcio · YOLOv8n · OpenCV",
    description: "Одноразовая загрузка модели при старте, CPU PyTorch, server streaming кадров и pytest-тесты.",
  },
  {
    name: "Standalone Web UI",
    path: "/web",
    stack: "HTML · CSS · ES-модули",
    description: "Чистый фронтенд без фреймворков и сборщиков, токены дизайна, Bento-сетка и canvas-оверлей.",
  },
];

const COMMANDS = [
  { label: "Запуск всего стека", cmd: "docker compose up --build" },
  { label: "Тесты Go Gateway", cmd: "cd gateway && go test -v ./..." },
  { label: "Тесты Python ML", cmd: "cd ml && pytest -v" },
];

export function DockerStackView() {
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const handleCopy = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      window.setTimeout(() => setCopiedCmd(null), 1600);
    } catch {
      setCopiedCmd(null);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <section className="bento-card lg:col-span-8">
        <div className="flex items-center gap-2.5">
          <Server className="h-4 w-4 text-blue-400" />
          <h2 className="font-display text-base font-semibold text-slate-100">
            Архитектура Docker Compose стека
          </h2>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">
          В репозитории подготовлен полный набор исходных файлов без комментариев: шлюз на Go, ML-сервис детекции на Python с YOLOv8n, общий gRPC-контракт, фронтенд на чистых ES-модулях, тесты и README с Mermaid-схемой.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {STACK_MODULES.map((mod) => (
            <div
              key={mod.path}
              className="border-t border-white/10 pt-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  {mod.name}
                </h3>
                <span className="font-mono-tabular text-[11px] text-slate-400">
                  {mod.path}
                </span>
              </div>
              <div className="mt-1 text-xs text-blue-300">{mod.stack}</div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                {mod.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="bento-card flex flex-col gap-4 lg:col-span-4">
        <div className="flex items-center gap-2.5">
          <Terminal className="h-4 w-4 text-emerald-400" />
          <h2 className="font-display text-base font-semibold text-slate-100">
            Команды запуска
          </h2>
        </div>

        <div className="flex flex-col gap-3">
          {COMMANDS.map((item) => {
            const copied = copiedCmd === item.cmd;
            return (
              <div key={item.cmd} className="border-t border-white/10 pt-3">
                <div className="mb-1.5 text-xs text-slate-400">{item.label}</div>
                <div className="flex items-center justify-between gap-2 rounded-lg bg-[#0f1115] px-3 py-2 border border-white/10">
                  <code className="font-mono-tabular truncate text-xs text-slate-100">
                    {item.cmd}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy(item.cmd)}
                    aria-label={`Скопировать команду ${item.label}`}
                    className="shrink-0 text-slate-400 transition-colors hover:text-slate-100 cursor-pointer"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
