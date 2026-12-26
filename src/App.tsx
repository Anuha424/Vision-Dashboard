import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { fetchHealth, streamAnalysis, validateUploadBinary } from "./api";
import { ClassCountersCard } from "./components/ClassCountersCard";
import { DockerStackView } from "./components/DockerStackView";
import { EventLogCard } from "./components/EventLogCard";
import { MediaViewport } from "./components/MediaViewport";
import { PatchesView } from "./components/PatchesView";
import { ProgressCard } from "./components/ProgressCard";
import { SnowCanvas } from "./components/SnowCanvas";
import { SnowmanWorkshop } from "./components/SnowmanWorkshop";
import { SystemStatusCard } from "./components/SystemStatusCard";
import { ACCEPTED_EXTENSIONS, MAX_CLIENT_UPLOAD_BYTES } from "./constants";
import { encodeImageUrlToFrame, extractVideoFrames } from "./media";
import { FrameResult, HealthStatus, JobStatus, LogEntry, SampleScene } from "./types";

type ActiveTab = "workspace" | "events" | "patches" | "docker";

interface ActiveMediaSource {
  kind: "file" | "sample";
  file?: File;
  sample?: SampleScene;
}

const BALL_COST = 30;

export default function App() {
  const headerInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const activeSourceRef = useRef<ActiveMediaSource | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>("workspace");
  const [status, setStatus] = useState<JobStatus>("idle");
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<"image" | "video" | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileSizeBytes, setFileSizeBytes] = useState<number>(0);
  const [mediaDimensions, setMediaDimensions] = useState<{ width: number; height: number } | null>(null);
  const [frames, setFrames] = useState<FrameResult[]>([]);
  const [logEntries, setLogEntries] = useState<LogEntry[]>([]);
  const [progress, setProgress] = useState(0);
  const [processedFrames, setProcessedFrames] = useState(0);
  const [totalFrames, setTotalFrames] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedClass, setSelectedClass] = useState<string | null>(null);
  const [confidenceThreshold, setConfidenceThreshold] = useState(0.35);
  const [seekRequest, setSeekRequest] = useState<{ timestampMs: number; nonce: number } | null>(null);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);

  const [snowEnabled, setSnowEnabled] = useState(true);
  const [snowBurstKey, setSnowBurstKey] = useState(0);
  const [snowCharge, setSnowCharge] = useState(40);
  const [rolledBalls, setRolledBalls] = useState(0);
  const [stackedBalls, setStackedBalls] = useState(0);
  const [cardSnow, setCardSnow] = useState<Record<string, number>>({
    media: 0.72,
    counters: 0.85,
    status: 0.65,
    progress: 0.78,
    log: 0.7,
    patches: 0.8,
    docker: 0.75,
  });

  const handleFlakeAccumulate = useCallback(() => {
    setCardSnow((prev) => {
      const next: Record<string, number> = {};
      for (const [k, v] of Object.entries(prev)) {
        next[k] = Math.min(1, v + 0.08);
      }
      return next;
    });
    setSnowCharge((prev) => Math.min(100, prev + 4));
  }, []);

  const handleScoopCardSnow = useCallback((cardKey: string) => {
    setCardSnow((prev) => {
      const current = prev[cardKey] ?? 0.5;
      if (current <= 0.1) {
        return prev;
      }
      return { ...prev, [cardKey]: Math.max(0.08, current - 0.35) };
    });
    setSnowCharge((prev) => Math.min(100, prev + 18));
    setSnowBurstKey((k) => k + 1);
  }, []);

  const handleGatherSnow = useCallback(() => {
    setSnowCharge((prev) => Math.min(100, prev + 20));
    setSnowBurstKey((k) => k + 1);
  }, []);

  const handleRollBall = useCallback(() => {
    setSnowCharge((prev) => {
      if (prev < BALL_COST) {
        return prev;
      }
      setRolledBalls((currentRolled) => {
        if (currentRolled + stackedBalls >= 3) {
          return currentRolled;
        }
        return currentRolled + 1;
      });
      return prev - BALL_COST;
    });
  }, [stackedBalls]);

  const handleStackBall = useCallback(() => {
    if (rolledBalls <= 0 || stackedBalls >= 3) {
      return;
    }
    setRolledBalls((r) => Math.max(0, r - 1));
    setStackedBalls((s) => {
      const next = Math.min(3, s + 1);
      if (next === 3) {
        setSnowBurstKey((k) => k + 1);
      }
      return next;
    });
  }, [rolledBalls, stackedBalls]);

  const handleResetSnowman = useCallback(() => {
    setRolledBalls(0);
    setStackedBalls(0);
    setSnowCharge((prev) => Math.max(prev, 45));
  }, []);

  const refreshHealth = useCallback(async () => {
    setHealthLoading(true);
    try {
      const next = await fetchHealth();
      setHealth(next);
    } catch {
      setHealth({
        status: "offline",
        engine: "Gemini Vision API",
        model: "gemini-helium",
        configured: false,
        uptimeSeconds: 0,
        maxUploadBytes: MAX_CLIENT_UPLOAD_BYTES,
        activeJobs: 0,
        completedChecks: 0,
        latencyMs: 0,
      });
    } finally {
      setHealthLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshHealth();
    return () => {
      abortRef.current?.abort();
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, [refreshHealth]);

  const stopActiveRun = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, []);

  const clearObjectUrl = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  const resetWorkspace = useCallback(() => {
    stopActiveRun();
    clearObjectUrl();
    activeSourceRef.current = null;
    setStatus("idle");
    setMediaUrl(null);
    setMediaType(null);
    setFileName(null);
    setFileSizeBytes(0);
    setMediaDimensions(null);
    setFrames([]);
    setLogEntries([]);
    setProgress(0);
    setProcessedFrames(0);
    setTotalFrames(0);
    setElapsedMs(0);
    setErrorMessage(null);
    setSelectedClass(null);
    setSeekRequest(null);
  }, [stopActiveRun, clearObjectUrl]);

  const executeAnalysis = useCallback(
    async (
      previewUrl: string,
      resolvedMediaType: "image" | "video",
      resolvedFileName: string,
      resolvedSize: number
    ) => {
      stopActiveRun();
      const controller = new AbortController();
      abortRef.current = controller;

      setActiveTab("workspace");
      setMediaUrl(previewUrl);
      setMediaType(resolvedMediaType);
      setFileName(resolvedFileName);
      setFileSizeBytes(resolvedSize);
      setFrames([]);
      setLogEntries([]);
      setSelectedClass(null);
      setErrorMessage(null);
      setProgress(4);
      setProcessedFrames(0);
      setTotalFrames(resolvedMediaType === "video" ? 0 : 1);
      setElapsedMs(0);
      setStatus("processing");

      const started = performance.now();
      let sawTerminalError = false;

      try {
        let preparedFrames;
        if (resolvedMediaType === "image") {
          const encoded = await encodeImageUrlToFrame(previewUrl);
          setMediaDimensions({ width: encoded.width, height: encoded.height });
          preparedFrames = [encoded.frame];
          setTotalFrames(1);
        } else {
          const extracted = await extractVideoFrames(previewUrl, controller.signal);
          setMediaDimensions({ width: extracted.width, height: extracted.height });
          preparedFrames = extracted.frames;
          setTotalFrames(extracted.frames.length);
        }

        if (controller.signal.aborted) {
          return;
        }

        const jobId = `job_${Date.now().toString(36)}`;
        await streamAnalysis(
          {
            jobId,
            mediaType: resolvedMediaType,
            fileName: resolvedFileName,
            frames: preparedFrames,
          },
          {
            onStatus: (info) => {
              setTotalFrames(info.totalFrames);
              setProgress((prev) => Math.max(prev, info.progress));
            },
            onDetection: (frame) => {
              setFrames((prev) => [...prev, frame]);
              setProcessedFrames((prev) => prev + 1);
              setProgress(frame.progress);
              setElapsedMs(Math.round(performance.now() - started));
              if (frame.objects.length > 0) {
                const nowMs = Date.now();
                const incoming: LogEntry[] = frame.objects.map((obj, idx) => ({
                  id: `${jobId}_${frame.frameIndex}_${idx}_${nowMs}`,
                  frameIndex: frame.frameIndex,
                  timestampMs: frame.timestampMs,
                  className: obj.className,
                  confidence: obj.confidence,
                  bbox: obj.bbox,
                  createdAtMs: nowMs,
                }));
                setLogEntries((prev) => [...incoming, ...prev].slice(0, 400));
              }
            },
            onComplete: (summary) => {
              setProgress(100);
              setElapsedMs(summary.durationMs);
              setStatus("ready");
              refreshHealth();
            },
            onError: (message) => {
              sawTerminalError = true;
              setErrorMessage(message);
              setStatus("error");
            },
          },
          controller.signal
        );

        if (!controller.signal.aborted && !sawTerminalError) {
          setStatus((prev) => (prev === "processing" ? "ready" : prev));
        }
      } catch (err) {
        if (controller.signal.aborted) {
          setStatus("idle");
          return;
        }
        const message = err instanceof Error ? err.message : "Неизвестная ошибка обработки.";
        setErrorMessage(message);
        setStatus("error");
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
      }
    },
    [stopActiveRun, refreshHealth]
  );

  const handleSelectFile = useCallback(
    async (file: File) => {
      stopActiveRun();
      setActiveTab("workspace");
      setErrorMessage(null);
      setStatus("uploading");
      setProgress(10);
      setFileName(file.name);
      setFileSizeBytes(file.size);

      if (file.size === 0) {
        setErrorMessage("Выбранный файл пуст.");
        setStatus("error");
        return;
      }
      if (file.size > MAX_CLIENT_UPLOAD_BYTES) {
        setErrorMessage("Размер файла превышает лимит 25 МБ.");
        setStatus("error");
        return;
      }

      try {
        const validation = await validateUploadBinary(file);
        clearObjectUrl();
        const url = URL.createObjectURL(file);
        objectUrlRef.current = url;
        activeSourceRef.current = { kind: "file", file };
        await executeAnalysis(url, validation.mediaType, file.name, validation.sizeBytes);
      } catch (err) {
        const message = err instanceof Error ? err.message : "Не удалось проверить файл.";
        setErrorMessage(message);
        setStatus("error");
      }
    },
    [stopActiveRun, clearObjectUrl, executeAnalysis]
  );

  const handleSelectSample = useCallback(
    async (scene: SampleScene) => {
      stopActiveRun();
      clearObjectUrl();
      setActiveTab("workspace");
      setErrorMessage(null);
      setStatus("uploading");
      setFileName(scene.fileName);
      setMediaUrl(scene.imageUrl);
      setMediaType("image");
      activeSourceRef.current = { kind: "sample", sample: scene };

      try {
        const res = await fetch(scene.imageUrl);
        if (!res.ok) {
          throw new Error("Не удалось загрузить тестовую сцену.");
        }
        const blob = await res.blob();
        setFileSizeBytes(blob.size);
        await executeAnalysis(scene.imageUrl, "image", scene.fileName, blob.size);
      } catch (err) {
        const message = err instanceof Error ? err.message : "Ошибка загрузки тестовой сцены.";
        setErrorMessage(message);
        setStatus("error");
      }
    },
    [stopActiveRun, clearObjectUrl, executeAnalysis]
  );

  const handleRetry = useCallback(() => {
    const source = activeSourceRef.current;
    if (!source) {
      return;
    }
    if (source.kind === "file" && source.file) {
      handleSelectFile(source.file);
    } else if (source.kind === "sample" && source.sample) {
      handleSelectSample(source.sample);
    }
  }, [handleSelectFile, handleSelectSample]);

  const handleCancel = useCallback(() => {
    stopActiveRun();
    setStatus(frames.length > 0 ? "ready" : "idle");
  }, [stopActiveRun, frames.length]);

  const handleJumpToTime = useCallback((timestampMs: number) => {
    setActiveTab("workspace");
    setSeekRequest({ timestampMs, nonce: Date.now() });
  }, []);

  const classCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const frame of frames) {
      for (const obj of frame.objects) {
        if (obj.confidence < confidenceThreshold) {
          continue;
        }
        map.set(obj.className, (map.get(obj.className) ?? 0) + 1);
      }
    }
    return Array.from(map.entries())
      .map(([className, count]) => ({ className, count }))
      .sort((a, b) => b.count - a.count);
  }, [frames, confidenceThreshold]);

  const totalDetections = useMemo(
    () => classCounts.reduce((acc, item) => acc + item.count, 0),
    [classCounts]
  );

  return (
    <div className="min-h-screen bg-[#f6f6f4] pb-20 text-[#0a0a0a]">
      <SnowCanvas
        enabled={snowEnabled}
        burstKey={snowBurstKey}
        onFlakeAccumulate={handleFlakeAccumulate}
      />

      <header className="sticky top-0 z-20 border-b border-black/10 bg-[#f6f6f4]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab("workspace");
            }}
            className="font-display text-lg font-bold tracking-tight text-[#0a0a0a] whitespace-nowrap shrink-0 sm:text-xl"
          >
            Vision Dashboard
          </a>

          <nav className="flex items-center gap-3 overflow-x-auto text-xs font-medium sm:gap-6 sm:text-sm" aria-label="Основная навигация">
            <button
              type="button"
              onClick={() => setActiveTab("workspace")}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 ${
                activeTab === "workspace"
                  ? "border-b border-[#0a0a0a] text-[#0a0a0a]"
                  : "text-[#737373] hover:text-[#0a0a0a]"
              }`}
            >
              Дашборд
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("events")}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 ${
                activeTab === "events"
                  ? "border-b border-[#0a0a0a] text-[#0a0a0a]"
                  : "text-[#737373] hover:text-[#0a0a0a]"
              }`}
            >
              Журнал
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("patches")}
              className={`font-mono-tabular transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 ${
                activeTab === "patches"
                  ? "border-b border-[#0a0a0a] text-[#0a0a0a]"
                  : "text-[#737373] hover:text-[#0a0a0a]"
              }`}
            >
              PATCHS.TXT
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("docker")}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 ${
                activeTab === "docker"
                  ? "border-b border-[#0a0a0a] text-[#0a0a0a]"
                  : "text-[#737373] hover:text-[#0a0a0a]"
              }`}
            >
              Стек Docker
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <input
              ref={headerInputRef}
              type="file"
              accept={ACCEPTED_EXTENSIONS}
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  handleSelectFile(file);
                }
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => headerInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0a0a0a] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#262626] whitespace-nowrap shrink-0 cursor-pointer sm:px-4"
            >
              <Upload className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Загрузить медиа</span>
              <span className="sm:hidden">Файл</span>
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8">
        {activeTab === "patches" ? (
          <PatchesView
            snowEnabled={snowEnabled}
            snowLevel={cardSnow.patches ?? 0.75}
            onScoopSnow={() => handleScoopCardSnow("patches")}
          />
        ) : activeTab === "docker" ? (
          <DockerStackView
            snowEnabled={snowEnabled}
            snowLevel={cardSnow.docker ?? 0.75}
            onScoopSnow={() => handleScoopCardSnow("docker")}
          />
        ) : activeTab === "events" ? (
          <div className="grid grid-cols-1 gap-5">
            <EventLogCard
              entries={logEntries}
              selectedClass={selectedClass}
              confidenceThreshold={confidenceThreshold}
              mediaType={mediaType}
              snowEnabled={snowEnabled}
              snowLevel={cardSnow.log ?? 0.7}
              onScoopSnow={() => handleScoopCardSnow("log")}
              onJumpToTime={handleJumpToTime}
              onSelectClass={setSelectedClass}
            />
            <ClassCountersCard
              counts={classCounts}
              totalObjects={totalDetections}
              selectedClass={selectedClass}
              snowEnabled={snowEnabled}
              snowLevel={cardSnow.counters ?? 0.8}
              onScoopSnow={() => handleScoopCardSnow("counters")}
              onSelectClass={setSelectedClass}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <MediaViewport
                status={status}
                mediaUrl={mediaUrl}
                mediaType={mediaType}
                fileName={fileName}
                fileSizeBytes={fileSizeBytes}
                mediaDimensions={mediaDimensions}
                frames={frames}
                selectedClass={selectedClass}
                confidenceThreshold={confidenceThreshold}
                errorMessage={errorMessage}
                seekRequest={seekRequest}
                snowEnabled={snowEnabled}
                snowLevel={cardSnow.media ?? 0.72}
                onScoopSnow={() => handleScoopCardSnow("media")}
                onSelectFile={handleSelectFile}
                onSelectSample={handleSelectSample}
                onRetry={handleRetry}
                onReset={resetWorkspace}
                onActiveTimeChange={() => undefined}
              />
            </div>

            <div className="flex flex-col gap-5 lg:col-span-4">
              <ClassCountersCard
                counts={classCounts}
                totalObjects={totalDetections}
                selectedClass={selectedClass}
                snowEnabled={snowEnabled}
                snowLevel={cardSnow.counters ?? 0.85}
                onScoopSnow={() => handleScoopCardSnow("counters")}
                onSelectClass={setSelectedClass}
              />
              <SystemStatusCard
                health={health}
                loading={healthLoading}
                confidenceThreshold={confidenceThreshold}
                snowEnabled={snowEnabled}
                snowLevel={cardSnow.status ?? 0.65}
                onScoopSnow={() => handleScoopCardSnow("status")}
                onConfidenceChange={setConfidenceThreshold}
                onRefresh={refreshHealth}
              />
            </div>

            <div className="lg:col-span-5">
              <ProgressCard
                status={status}
                progress={progress}
                processedFrames={processedFrames}
                totalFrames={totalFrames}
                elapsedMs={elapsedMs}
                totalDetections={totalDetections}
                mediaType={mediaType}
                errorMessage={errorMessage}
                snowEnabled={snowEnabled}
                snowLevel={cardSnow.progress ?? 0.78}
                onScoopSnow={() => handleScoopCardSnow("progress")}
                onCancel={handleCancel}
                onRetry={handleRetry}
              />
            </div>

            <div className="lg:col-span-7">
              <EventLogCard
                entries={logEntries}
                selectedClass={selectedClass}
                confidenceThreshold={confidenceThreshold}
                mediaType={mediaType}
                snowEnabled={snowEnabled}
                snowLevel={cardSnow.log ?? 0.7}
                onScoopSnow={() => handleScoopCardSnow("log")}
                onJumpToTime={handleJumpToTime}
                onSelectClass={setSelectedClass}
              />
            </div>
          </div>
        )}
      </main>

      <SnowmanWorkshop
        snowEnabled={snowEnabled}
        snowCharge={snowCharge}
        rolledBalls={rolledBalls}
        stackedBalls={stackedBalls}
        onToggleSnow={() => setSnowEnabled((prev) => !prev)}
        onGatherSnow={handleGatherSnow}
        onRollBall={handleRollBall}
        onStackBall={handleStackBall}
        onResetSnowman={handleResetSnowman}
      />
    </div>
  );
}
