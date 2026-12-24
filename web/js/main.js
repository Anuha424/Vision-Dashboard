import { fetchHealth, openStream, uploadMedia } from "./api.js";
import { findFrameForTime, renderOverlay } from "./overlay.js";
import { resetState, state } from "./state.js";
import { formatBytes, formatTime, renderCounters, renderLogs, renderProgress } from "./ui.js";

const elements = {
  fileInput: document.getElementById("file-input"),
  uploadTrigger: document.getElementById("upload-trigger"),
  emptyUploadBtn: document.getElementById("empty-upload-btn"),
  dropZone: document.getElementById("drop-zone"),
  emptyState: document.getElementById("empty-state"),
  imagePlayer: document.getElementById("image-player"),
  videoPlayer: document.getElementById("video-player"),
  overlayCanvas: document.getElementById("overlay-canvas"),
  errorOverlay: document.getElementById("error-overlay"),
  errorMessage: document.getElementById("error-message"),
  retryBtn: document.getElementById("retry-btn"),
  mediaMeta: document.getElementById("media-meta"),
  mediaFooter: document.getElementById("media-footer"),
  frameIndicator: document.getElementById("frame-indicator"),
  visibleCount: document.getElementById("visible-count"),
  toggleOverlay: document.getElementById("toggle-overlay"),
  resetBtn: document.getElementById("reset-btn"),
  countersList: document.getElementById("class-counters"),
  countersEmpty: document.getElementById("counters-empty"),
  totalObjects: document.getElementById("total-objects"),
  clearFilter: document.getElementById("clear-filter"),
  systemStatusText: document.getElementById("system-status-text"),
  statusModel: document.getElementById("status-model"),
  statusLimit: document.getElementById("status-limit"),
  statusGateway: document.getElementById("status-gateway"),
  statusMl: document.getElementById("status-ml"),
  refreshHealth: document.getElementById("refresh-health"),
  confidenceInput: document.getElementById("confidence-input"),
  confidenceValue: document.getElementById("confidence-value"),
  liveIndicator: document.getElementById("live-indicator"),
  jobStatusLabel: document.getElementById("job-status-label"),
  cancelBtn: document.getElementById("cancel-btn"),
  framesMeta: document.getElementById("frames-meta"),
  progressPercent: document.getElementById("progress-percent"),
  progressFill: document.getElementById("progress-fill"),
  statTotal: document.getElementById("stat-total"),
  statDuration: document.getElementById("stat-duration"),
  statSource: document.getElementById("stat-source"),
  logSummary: document.getElementById("log-summary"),
  logSearch: document.getElementById("log-search"),
  logBody: document.getElementById("log-body"),
  logEmpty: document.getElementById("log-empty"),
};

let stopStream = null;
let startedAt = 0;

function activeMediaElement() {
  return state.mediaType === "video" ? elements.videoPlayer : elements.imagePlayer;
}

function drawCurrentFrame() {
  const mediaEl = activeMediaElement();
  const timeMs = state.mediaType === "video" ? Math.round((elements.videoPlayer.currentTime || 0) * 1000) : 0;
  const frame = findFrameForTime(state.frames, timeMs);
  const count = renderOverlay(elements.overlayCanvas, elements.dropZone, mediaEl, frame, {
    showOverlay: state.showOverlay,
    selectedClass: state.selectedClass,
    confidenceThreshold: state.confidenceThreshold,
  });
  elements.frameIndicator.textContent = `Кадр ${frame ? frame.frameIndex + 1 : 0} · ${formatTime(timeMs)}`;
  elements.visibleCount.textContent = `В кадре: ${count}`;
}

function refreshView() {
  renderProgress(elements);
  renderCounters(elements, (className) => {
    state.selectedClass = state.selectedClass === className ? null : className;
    refreshView();
  });
  renderLogs(elements, (entry) => {
    if (state.mediaType === "video") {
      elements.videoPlayer.currentTime = entry.timestampMs / 1000;
      drawCurrentFrame();
    } else {
      state.selectedClass = state.selectedClass === entry.className ? null : entry.className;
      refreshView();
    }
  });
  drawCurrentFrame();
}

function clearWorkspace() {
  if (stopStream) {
    stopStream();
    stopStream = null;
  }
  resetState();
  elements.emptyState.hidden = false;
  elements.imagePlayer.hidden = true;
  elements.imagePlayer.removeAttribute("src");
  elements.videoPlayer.hidden = true;
  elements.videoPlayer.removeAttribute("src");
  elements.errorOverlay.hidden = true;
  elements.mediaFooter.hidden = true;
  elements.toggleOverlay.hidden = true;
  elements.resetBtn.hidden = true;
  elements.mediaMeta.textContent = "JPEG, PNG, MP4 (H.264), WebM · до 50 МБ";
  refreshView();
}

async function loadHealth() {
  try {
    const { ok, data } = await fetchHealth();
    elements.systemStatusText.textContent = ok ? "Доступен" : "Ограничен";
    elements.systemStatusText.className = `status-label ${ok ? "ok" : "err"}`;
    elements.statusModel.textContent = data.modelName || "—";
    elements.statusLimit.textContent = data.maxUploadBytes ? formatBytes(data.maxUploadBytes) : "—";
    elements.statusGateway.textContent = data.gateway || "—";
    elements.statusMl.textContent = data.mlStatus || "—";
  } catch {
    elements.systemStatusText.textContent = "Недоступен";
    elements.systemStatusText.className = "status-label err";
  }
}

async function handleFile(file) {
  if (stopStream) {
    stopStream();
    stopStream = null;
  }
  resetState();
  state.status = "uploading";
  state.fileName = file.name;
  state.sizeBytes = file.size;
  elements.errorOverlay.hidden = true;
  refreshView();

  try {
    const meta = await uploadMedia(file, state.confidenceThreshold);
    state.jobId = meta.jobId;
    state.mediaType = meta.mediaType;
    state.mediaUrl = `/api/media/${encodeURIComponent(meta.fileId)}`;
    state.status = "processing";
    state.progress = 2;
    startedAt = performance.now();

    elements.emptyState.hidden = true;
    elements.mediaFooter.hidden = false;
    elements.toggleOverlay.hidden = false;
    elements.resetBtn.hidden = false;
    elements.mediaMeta.textContent = `${file.name} · ${formatBytes(meta.sizeBytes)}`;

    if (meta.mediaType === "video") {
      elements.imagePlayer.hidden = true;
      elements.videoPlayer.hidden = false;
      elements.videoPlayer.src = state.mediaUrl;
    } else {
      elements.videoPlayer.hidden = true;
      elements.imagePlayer.hidden = false;
      elements.imagePlayer.src = state.mediaUrl;
    }

    refreshView();

    stopStream = openStream(meta.jobId, {
      onStatus: () => {
        state.status = "processing";
        refreshView();
      },
      onDetection: (event) => {
        state.frames.push(event);
        state.processedFrames += 1;
        state.totalFrames = event.totalFrames || state.processedFrames;
        state.progress = event.progress || state.progress;
        state.durationMs = Math.round(performance.now() - startedAt);
        for (const obj of event.objects || []) {
          state.logs.unshift({
            frameIndex: event.frameIndex,
            timestampMs: event.timestampMs,
            className: obj.className,
            confidence: obj.confidence,
            bbox: obj.bbox,
          });
        }
        state.logs = state.logs.slice(0, 300);
        refreshView();
      },
      onComplete: () => {
        state.status = "ready";
        state.progress = 100;
        state.durationMs = Math.round(performance.now() - startedAt);
        stopStream = null;
        refreshView();
      },
      onError: (message) => {
        state.status = "error";
        state.errorMessage = message;
        elements.errorMessage.textContent = message;
        elements.errorOverlay.hidden = false;
        stopStream = null;
        refreshView();
      },
    });
  } catch (err) {
    state.status = "error";
    state.errorMessage = err.message || "Ошибка загрузки";
    elements.errorMessage.textContent = state.errorMessage;
    elements.errorOverlay.hidden = false;
    refreshView();
  }
}

elements.uploadTrigger.addEventListener("click", () => elements.fileInput.click());
elements.emptyUploadBtn.addEventListener("click", () => elements.fileInput.click());
elements.retryBtn.addEventListener("click", () => clearWorkspace());
elements.resetBtn.addEventListener("click", () => clearWorkspace());
elements.refreshHealth.addEventListener("click", () => loadHealth());

elements.fileInput.addEventListener("change", (event) => {
  const file = event.target.files?.[0];
  if (file) {
    handleFile(file);
  }
  event.target.value = "";
});

elements.dropZone.addEventListener("dragover", (event) => {
  event.preventDefault();
  elements.dropZone.classList.add("drag-over");
});

elements.dropZone.addEventListener("dragleave", () => {
  elements.dropZone.classList.remove("drag-over");
});

elements.dropZone.addEventListener("drop", (event) => {
  event.preventDefault();
  elements.dropZone.classList.remove("drag-over");
  const file = event.dataTransfer?.files?.[0];
  if (file) {
    handleFile(file);
  }
});

elements.toggleOverlay.addEventListener("click", () => {
  state.showOverlay = !state.showOverlay;
  elements.toggleOverlay.textContent = state.showOverlay ? "Рамки вкл." : "Рамки выкл.";
  drawCurrentFrame();
});

elements.clearFilter.addEventListener("click", () => {
  state.selectedClass = null;
  refreshView();
});

elements.confidenceInput.addEventListener("input", (event) => {
  const pct = Number(event.target.value);
  state.confidenceThreshold = pct / 100;
  elements.confidenceValue.textContent = `${pct}%`;
  refreshView();
});

elements.logSearch.addEventListener("input", (event) => {
  state.searchQuery = event.target.value;
  refreshView();
});

elements.cancelBtn.addEventListener("click", () => {
  if (stopStream) {
    stopStream();
    stopStream = null;
  }
  state.status = state.frames.length > 0 ? "ready" : "idle";
  refreshView();
});

elements.imagePlayer.addEventListener("load", () => drawCurrentFrame());
elements.videoPlayer.addEventListener("timeupdate", () => drawCurrentFrame());
elements.videoPlayer.addEventListener("seeked", () => drawCurrentFrame());
elements.videoPlayer.addEventListener("loadedmetadata", () => drawCurrentFrame());
window.addEventListener("resize", () => drawCurrentFrame());

loadHealth();
refreshView();
