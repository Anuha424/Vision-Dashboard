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

export function renderTimeline(elements, currentTimeMs, durationMs, onSeek) {
  if (!state.mediaUrl) {
    elements.timelinePanel.hidden = true;
    return;
  }
  elements.timelinePanel.hidden = false;

  const track = elements.timelineTrack;
  const playhead = elements.timelinePlayhead;
  track.replaceChildren();

  if (state.frames.length === 0) {
    elements.timelineLabel.textContent = state.mediaType === "video" ? "Таймлайн детекций" : "Распределение уверенности";
    elements.timelineMeta.textContent = "Ожидание первого кадра";
    playhead.hidden = true;
    track.append(playhead);
    return;
  }

  const barColor = state.selectedClass ? classColor(state.selectedClass) : "#0a0a0a";

  if (state.mediaType === "image") {
    const buckets = [
      { label: "0–40%", min: 0, max: 0.4 },
      { label: "40–55%", min: 0.4, max: 0.55 },
      { label: "55–70%", min: 0.55, max: 0.7 },
      { label: "70–85%", min: 0.7, max: 0.85 },
      { label: "85–100%", min: 0.85, max: 1.01 },
    ];
    const objects = state.frames.flatMap((frame) =>
      (frame.objects || []).filter(
        (obj) =>
          obj.confidence >= state.confidenceThreshold &&
          (!state.selectedClass || obj.className === state.selectedClass)
      )
    );
    const counts = buckets.map((b) => ({
      label: b.label,
      count: objects.filter((o) => o.confidence >= b.min && o.confidence < b.max).length,
    }));
    const maxCount = Math.max(1, ...counts.map((c) => c.count));
    elements.timelineLabel.textContent = "Распределение уверенности объектов";
    elements.timelineMeta.textContent = `Всего: ${objects.length}`;
    playhead.hidden = true;

    for (const c of counts) {
      const slot = document.createElement("div");
      slot.className = "timeline-slot";
      slot.title = `${c.label}: ${c.count}`;
      const bar = document.createElement("span");
      bar.className = "timeline-bar";
      bar.style.backgroundColor = c.count === 0 ? "rgba(255,255,255,0.1)" : barColor;
      bar.style.opacity = c.count === 0 ? "0.45" : "0.88";
      bar.style.transform = `scaleY(${c.count === 0 ? 0.1 : Math.max(0.18, c.count / maxCount)})`;
      slot.append(bar);
      track.append(slot);
    }
    track.append(playhead);
    return;
  }

  const sorted = [...state.frames].sort((a, b) => a.timestampMs - b.timestampMs);
  const items = sorted.map((frame) => ({
    frameIndex: frame.frameIndex,
    timestampMs: frame.timestampMs,
    count: (frame.objects || []).filter(
      (obj) =>
        obj.confidence >= state.confidenceThreshold &&
        (!state.selectedClass || obj.className === state.selectedClass)
    ).length,
  }));
  const maxCount = Math.max(1, ...items.map((item) => item.count));
  const effDuration = Math.max(durationMs || 0, items[items.length - 1]?.timestampMs || 1);

  elements.timelineLabel.textContent = "Таймлайн детекций · нажмите для перемотки";
  elements.timelineMeta.textContent = `${formatTime(currentTimeMs)} / ${formatTime(effDuration)}`;

  for (const item of items) {
    const slot = document.createElement("button");
    slot.type = "button";
    slot.className = "timeline-slot";
    slot.title = `Кадр #${item.frameIndex + 1} · ${formatTime(item.timestampMs)} · объектов: ${item.count}`;
    slot.addEventListener("click", () => onSeek(item.timestampMs));
    const bar = document.createElement("span");
    bar.className = "timeline-bar";
    bar.style.backgroundColor = item.count === 0 ? "rgba(255,255,255,0.12)" : barColor;
    bar.style.opacity = item.count === 0 ? "0.4" : "0.82";
    bar.style.transform = `scaleY(${item.count === 0 ? 0.1 : Math.max(0.18, item.count / maxCount)})`;
    slot.append(bar);
    track.append(slot);
  }

  const pct = Math.max(0, Math.min(100, (currentTimeMs / effDuration) * 100));
  playhead.hidden = false;
  playhead.style.left = `${pct}%`;
  playhead.style.transform = "translateX(-50%)";
  track.append(playhead);
}

export function parsePatches(raw) {
  const releases = [];
  let current = null;
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }
    const match = /^\[([^\]]+)\]\s+(\S+)(?:\s+[—-]\s+(.+))?$/.exec(line);
    if (match) {
      current = {
        date: match[1].trim(),
        version: match[2].trim(),
        title: (match[3] || "Обновление").trim(),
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
        current.items.push({ category: "Изменение", text: cleaned });
      }
    }
  }
  return releases;
}

export function renderPatches(elements, rawText, mode) {
  const releases = parsePatches(rawText);
  elements.patchesMeta.textContent = `История патчей и обновлений проекта · Релизов: ${releases.length}`;
  elements.patchesRaw.textContent = rawText;
  elements.patchesEmpty.hidden = rawText.length > 0;
  elements.patchesList.hidden = mode === "raw";
  elements.patchesRaw.hidden = mode !== "raw";
  elements.patchesList.replaceChildren();

  if (mode === "raw") {
    return;
  }

  for (const release of releases) {
    const article = document.createElement("article");
    article.className = "patch-release";

    const header = document.createElement("div");
    header.className = "patch-header";

    const ver = document.createElement("span");
    ver.className = "patch-version mono";
    ver.textContent = release.version;

    const sep1 = document.createElement("span");
    sep1.textContent = "·";
    sep1.className = "muted-inline";

    const date = document.createElement("span");
    date.className = "patch-date mono";
    date.textContent = release.date;

    const sep2 = document.createElement("span");
    sep2.textContent = "·";
    sep2.className = "muted-inline";

    const title = document.createElement("h2");
    title.className = "patch-title";
    title.textContent = release.title;

    header.append(ver, sep1, date, sep2, title);

    const ul = document.createElement("ul");
    ul.className = "patch-items";

    for (const item of release.items) {
      const li = document.createElement("li");
      li.className = "patch-item";

      const cat = document.createElement("span");
      cat.className = "patch-cat";
      cat.textContent = item.category;

      const desc = document.createElement("span");
      desc.className = "patch-desc";
      desc.textContent = item.text;

      li.append(cat, desc);
      ul.append(li);
    }

    article.append(header, ul);
    elements.patchesList.append(article);
  }
}
