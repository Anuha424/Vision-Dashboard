import { classColor, getClassCounts, state } from "./state.js";

const STATUS_TEXT = {
  idle: "Ожидание файла",
  uploading: "Загрузка",
  processing: "Обработка",
  ready: "Готово",
  error: "Ошибка",
};

export function formatTime(ms) {
  const safe = Math.max(0, Math.round(ms));
  const sec = Math.floor(safe / 1000);
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  const t = Math.floor((safe % 1000) / 100);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${t}`;
}

export function formatBytes(bytes) {
  if (!bytes) {
    return "0 Б";
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} КБ`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

export function renderCounters(elements, onSelectClass) {
  const counts = getClassCounts();
  const total = counts.reduce((sum, item) => sum + item.count, 0);
  elements.totalObjects.textContent = String(total);
  elements.statTotal.textContent = String(total);
  elements.clearFilter.hidden = !state.selectedClass;
  elements.countersList.replaceChildren();
  elements.countersEmpty.hidden = counts.length > 0;

  if (counts.length === 0) {
    return;
  }

  const maxCount = counts[0].count || 1;
  for (const item of counts) {
    const li = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = `counter-item${state.selectedClass === item.className ? " active" : ""}`;
    button.addEventListener("click", () => onSelectClass(item.className));

    const row = document.createElement("div");
    row.className = "counter-row";

    const label = document.createElement("span");
    label.className = "counter-label mono";

    const swatch = document.createElement("span");
    swatch.className = "color-swatch";
    swatch.style.backgroundColor = classColor(item.className);

    const text = document.createElement("span");
    text.textContent = item.className;

    label.append(swatch, text);

    const countEl = document.createElement("span");
    countEl.className = "mono";
    countEl.textContent = String(item.count);

    row.append(label, countEl);

    const track = document.createElement("div");
    track.className = "bar-track";
    const fill = document.createElement("div");
    fill.className = "bar-fill";
    fill.style.backgroundColor = classColor(item.className);
    fill.style.transform = `scaleX(${Math.max(0.05, item.count / maxCount)})`;
    track.append(fill);

    button.append(row, track);
    li.append(button);
    elements.countersList.append(li);
  }
}

export function renderLogs(elements, onJump) {
  const q = state.searchQuery.trim().toLowerCase();
  const filtered = state.logs.filter((entry) => {
    if (entry.confidence < state.confidenceThreshold) {
      return false;
    }
    if (state.selectedClass && entry.className !== state.selectedClass) {
      return false;
    }
    if (q && !entry.className.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  elements.logSummary.textContent = `Показано: ${filtered.length} · из ${state.logs.length}`;
  elements.logEmpty.hidden = filtered.length > 0;
  elements.logBody.replaceChildren();

  for (const entry of filtered.slice(0, 120)) {
    const tr = document.createElement("tr");
    tr.className = "log-row";
    tr.addEventListener("click", () => onJump(entry));

    const timeTd = document.createElement("td");
    timeTd.className = "mono";
    timeTd.textContent = formatTime(entry.timestampMs);

    const frameTd = document.createElement("td");
    frameTd.className = "mono";
    frameTd.textContent = `#${entry.frameIndex + 1}`;

    const classTd = document.createElement("td");
    classTd.className = "mono";
    classTd.textContent = entry.className;

    const confTd = document.createElement("td");
    confTd.className = "mono align-right";
    confTd.textContent = `${Math.round(entry.confidence * 100)}%`;

    const bboxTd = document.createElement("td");
    bboxTd.className = "mono align-right";
    bboxTd.textContent = `${entry.bbox.x.toFixed(2)}, ${entry.bbox.y.toFixed(2)}, ${entry.bbox.width.toFixed(2)}, ${entry.bbox.height.toFixed(2)}`;

    tr.append(timeTd, frameTd, classTd, confTd, bboxTd);
    elements.logBody.append(tr);
  }
}

export function renderProgress(elements) {
  elements.jobStatusLabel.textContent = STATUS_TEXT[state.status] || state.status;
  elements.liveIndicator.hidden = state.status !== "processing";
  elements.cancelBtn.hidden = state.status !== "processing";
  elements.framesMeta.textContent = `Кадры: ${state.processedFrames} / ${state.totalFrames}`;
  const pct = Math.max(0, Math.min(100, Math.round(state.progress)));
  elements.progressPercent.textContent = `${pct}%`;
  elements.progressFill.style.transform = `scaleX(${pct / 100})`;
  elements.progressFill.className = "progress-fill";
  if (state.status === "ready") {
    elements.progressFill.classList.add("done");
  } else if (state.status === "error") {
    elements.progressFill.classList.add("error");
  }
  elements.statDuration.textContent = state.durationMs > 0 ? `${(state.durationMs / 1000).toFixed(1)} с` : "—";
  elements.statSource.textContent = state.mediaType === "video" ? "Видео" : state.mediaType === "image" ? "Фото" : "—";
}
