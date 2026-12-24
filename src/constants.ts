import { SampleScene } from "./types";

export const SAMPLE_SCENES: SampleScene[] = [
  {
    id: "city-crosswalk",
    title: "Городской перекрёсток",
    subtitle: "Пешеходы, транспорт, светофоры",
    imageUrl: "/src/assets/images/sample_city_crosswalk_1798116935193.jpg",
    fileName: "city_crosswalk.jpg",
  },
  {
    id: "logistics-warehouse",
    title: "Логистический склад",
    subtitle: "Персонал, техника, грузы",
    imageUrl: "/src/assets/images/sample_logistics_warehouse_1798116934706.jpg",
    fileName: "logistics_warehouse.jpg",
  },
  {
    id: "office-workspace",
    title: "Офисное пространство",
    subtitle: "Команда, ноутбуки, рабочие зоны",
    imageUrl: "/src/assets/images/sample_office_workspace_1798116935556.jpg",
    fileName: "office_workspace.jpg",
  },
];

const CLASS_PALETTE = [
  "#3b82f6",
  "#10b981",
  "#f59e0b",
  "#8b5cf6",
  "#ec4899",
  "#06b6d4",
  "#84cc16",
  "#f97316",
  "#14b8a6",
  "#6366f1",
];

const KNOWN_CLASS_COLORS: Record<string, string> = {
  person: "#10b981",
  car: "#3b82f6",
  bus: "#f59e0b",
  truck: "#f97316",
  bicycle: "#06b6d4",
  motorcycle: "#8b5cf6",
  "traffic light": "#ef4444",
  dog: "#eab308",
  cat: "#ec4899",
  laptop: "#6366f1",
  "cell phone": "#14b8a6",
  backpack: "#a855f7",
  chair: "#84cc16",
  cup: "#38bdf8",
  "potted plant": "#22c55e",
  tv: "#60a5fa",
};

export function getClassColor(className: string): string {
  const normalized = className.toLowerCase();
  if (KNOWN_CLASS_COLORS[normalized]) {
    return KNOWN_CLASS_COLORS[normalized];
  }
  let hash = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
  }
  return CLASS_PALETTE[hash % CLASS_PALETTE.length];
}

export const STATUS_LABELS: Record<string, string> = {
  idle: "Ожидание файла",
  uploading: "Загрузка и проверка",
  processing: "Потоковая обработка",
  ready: "Готово",
  error: "Ошибка",
};

export const ACCEPTED_EXTENSIONS = ".jpg,.jpeg,.png,.mp4,.webm,image/jpeg,image/png,video/mp4,video/webm";
export const MAX_CLIENT_UPLOAD_BYTES = 25 * 1024 * 1024;
export const MAX_VIDEO_SAMPLE_FRAMES = 8;
export const MAX_FRAME_DIMENSION = 1024;
