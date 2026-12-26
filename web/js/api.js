export async function fetchHealth() {
  const response = await fetch("/api/health", { cache: "no-store" });
  const data = await response.json();
  return { ok: response.ok, data };
}

export async function fetchPatches() {
  const response = await fetch("/api/patches", { cache: "no-store" });
  if (!response.ok) {
    throw new Error("Не удалось загрузить файл PATCHS.TXT");
  }
  return response.text();
}

export async function uploadMedia(file, confidence) {
  const form = new FormData();
  form.append("file", file);
  form.append("confidence", String(confidence));

  const response = await fetch("/api/upload", {
    method: "POST",
    body: form,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || "Ошибка загрузки файла");
  }
  return payload;
}

export function openStream(jobId, handlers) {
  const source = new EventSource(`/api/stream/${encodeURIComponent(jobId)}`);

  source.addEventListener("status", (event) => {
    handlers.onStatus(JSON.parse(event.data));
  });

  source.addEventListener("detection", (event) => {
    handlers.onDetection(JSON.parse(event.data));
  });

  source.addEventListener("complete", (event) => {
    handlers.onComplete(JSON.parse(event.data));
    source.close();
  });

  source.addEventListener("error", (event) => {
    let message = "Поток обработки прерван";
    if (event.data) {
      try {
        const parsed = JSON.parse(event.data);
        if (parsed.message) {
          message = parsed.message;
        }
      } catch {
        message = "Поток обработки прерван";
      }
    }
    source.close();
    handlers.onError(message);
  });

  return () => source.close();
}
