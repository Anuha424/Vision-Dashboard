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

function drawCornerBrackets(ctx, x, y, w, h, color) {
  const len = Math.max(8, Math.min(18, Math.min(w, h) * 0.24));
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x, y + len);
  ctx.lineTo(x, y);
  ctx.lineTo(x + len, y);
  ctx.moveTo(x + w - len, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + len);
  ctx.moveTo(x, y + h - len);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + len, y + h);
  ctx.moveTo(x + w - len, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w, y + h - len);
  ctx.stroke();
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

  ctx.font = "500 11px ui-monospace, Menlo, monospace";
  ctx.textBaseline = "top";
  const occupied = [];

  for (const obj of items) {
    const x = fit.x + obj.bbox.x * fit.width;
    const y = fit.y + obj.bbox.y * fit.height;
    const w = obj.bbox.width * fit.width;
    const h = obj.bbox.height * fit.height;
    const color = classColor(obj.className);

    ctx.fillStyle = `${color}16`;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = `${color}99`;
    ctx.lineWidth = 1.25;
    ctx.strokeRect(x, y, w, h);
    drawCornerBrackets(ctx, x, y, w, h, color);

    const text = `${obj.className} · ${Math.round(obj.confidence * 100)}%`;
    const tagW = ctx.measureText(text).width + 14;
    const tagH = 19;
    const tagX = Math.max(fit.x, Math.min(x, fit.x + fit.width - tagW));
    let tagY = y - tagH - 2 >= fit.y ? y - tagH - 2 : y + 2;

    for (const prev of occupied) {
      const ox = tagX < prev.x + prev.w + 2 && tagX + tagW > prev.x - 2;
      const oy = tagY < prev.y + prev.h + 2 && tagY + tagH > prev.y - 2;
      if (ox && oy && prev.y + prev.h + 3 + tagH <= fit.y + fit.height) {
        tagY = prev.y + prev.h + 3;
      }
    }
    occupied.push({ x: tagX, y: tagY, w: tagW, h: tagH });

    ctx.fillStyle = "rgba(11, 13, 18, 0.86)";
    ctx.fillRect(tagX, tagY, tagW, tagH);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.strokeRect(tagX, tagY, tagW, tagH);
    ctx.fillStyle = "#f3f6fb";
    ctx.fillText(text, tagX + 7, tagY + 4);
  }

  return items.length;
}
