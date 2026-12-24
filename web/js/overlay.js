import { classColor } from "./state.js";

function computeContain(cw, ch, nw, nh) {
  if (!cw || !ch || !nw || !nh) {
    return { x: 0, y: 0, width: cw, height: ch };
  }
  const cRatio = cw / ch;
  const mRatio = nw / nh;
  if (mRatio > cRatio) {
    const height = cw / mRatio;
    return { x: 0, y: (ch - height) / 2, width: cw, height };
  }
  const width = ch * mRatio;
  return { x: (cw - width) / 2, y: 0, width, height: ch };
}

export function findFrameForTime(frames, timeMs) {
  if (frames.length === 0) {
    return null;
  }
  let best = frames[0];
  let bestDiff = Math.abs(frames[0].timestampMs - timeMs);
  for (let i = 1; i < frames.length; i += 1) {
    const diff = Math.abs(frames[i].timestampMs - timeMs);
    if (diff < bestDiff) {
      best = frames[i];
      bestDiff = diff;
    }
  }
  return best;
}

export function renderOverlay(canvas, stage, mediaEl, frame, options) {
  const rect = stage.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.round(rect.width * dpr));
  canvas.height = Math.max(1, Math.round(rect.height * dpr));

  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, rect.width, rect.height);

  if (!options.showOverlay || !frame || !mediaEl) {
    return 0;
  }

  const nw = mediaEl.naturalWidth || mediaEl.videoWidth || 0;
  const nh = mediaEl.naturalHeight || mediaEl.videoHeight || 0;
  if (!nw || !nh) {
    return 0;
  }

  const fit = computeContain(rect.width, rect.height, nw, nh);
  const items = (frame.objects || []).filter(
    (obj) =>
      obj.confidence >= options.confidenceThreshold &&
      (!options.selectedClass || obj.className === options.selectedClass)
  );

  ctx.font = "600 11px ui-monospace, Menlo, monospace";
  ctx.textBaseline = "top";

  for (const obj of items) {
    const x = fit.x + obj.bbox.x * fit.width;
    const y = fit.y + obj.bbox.y * fit.height;
    const w = obj.bbox.width * fit.width;
    const h = obj.bbox.height * fit.height;
    const color = classColor(obj.className);

    ctx.fillStyle = `${color}22`;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);

    const text = `${obj.className} ${Math.round(obj.confidence * 100)}%`;
    const tagW = ctx.measureText(text).width + 12;
    const tagH = 18;
    const tagY = y - tagH >= fit.y ? y - tagH : y;
    ctx.fillStyle = color;
    ctx.fillRect(x, tagY, tagW, tagH);
    ctx.fillStyle = "#0b0d12";
    ctx.fillText(text, x + 6, tagY + 3);
  }

  return items.length;
}
