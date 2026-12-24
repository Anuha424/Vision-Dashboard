export const state = {
  status: "idle",
  jobId: null,
  mediaUrl: null,
  mediaType: null,
  fileName: "",
  sizeBytes: 0,
  frames: [],
  logs: [],
  progress: 0,
  processedFrames: 0,
  totalFrames: 0,
  durationMs: 0,
  selectedClass: null,
  confidenceThreshold: 0.35,
  showOverlay: true,
  searchQuery: "",
  errorMessage: "",
};

const PALETTE = [
  "#3b82f6",
  "#10b981",
  "#f59e0b",
  "#8b5cf6",
  "#ec4899",
  "#06b6d4",
  "#84cc16",
  "#f97316",
];

export function classColor(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return PALETTE[hash % PALETTE.length];
}

export function resetState() {
  state.status = "idle";
  state.jobId = null;
  state.mediaUrl = null;
  state.mediaType = null;
  state.fileName = "";
  state.sizeBytes = 0;
  state.frames = [];
  state.logs = [];
  state.progress = 0;
  state.processedFrames = 0;
  state.totalFrames = 0;
  state.durationMs = 0;
  state.selectedClass = null;
  state.errorMessage = "";
}

export function getClassCounts() {
  const counts = new Map();
  for (const frame of state.frames) {
    for (const obj of frame.objects || []) {
      if (obj.confidence < state.confidenceThreshold) {
        continue;
      }
      counts.set(obj.className, (counts.get(obj.className) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([className, count]) => ({ className, count }))
    .sort((a, b) => b.count - a.count);
}
