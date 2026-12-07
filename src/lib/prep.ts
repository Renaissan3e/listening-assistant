export type PrepItem = {
  id: string;
  book: string;
  unit: string;
  title: string;
  questionCount: number;
  duration: number;
  hasFix: boolean;
  hasSource: boolean;
};

export type Job = { id: string; status: string; log: string[]; contentId?: string };

async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  if (!res.ok) throw new Error((await res.text()) || String(res.status));
  return res.json() as Promise<T>;
}

export async function prepState(): Promise<{ items: PrepItem[] } | null> {
  try {
    return await api<{ items: PrepItem[] }>("/api/state");
  } catch {
    return null;
  }
}

export const startJob = (path: string, body: unknown) =>
  api<{ job: string }>(path, body);

export const jobStatus = (id: string) => api<Job>(`/api/job?id=${encodeURIComponent(id)}`);

export const loadDraft = (id: string) =>
  api<{ id: string; text: string; segments: number; pauses: number }>(
    `/api/draft?id=${encodeURIComponent(id)}`,
  );

export const saveDraft = (id: string, text: string) =>
  api<{ ok: boolean; segments: number }>("/api/draft", { id, text });

export const regenerate = (id: string) =>
  api<{ ok: boolean; text?: string; error?: string }>("/api/regenerate", { id });

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/** "5B-CH2 B" / "Chapter6-A" / "Listening CH6-Practice 1" -> unit + title */
export function parseName(stem: string): { unit: string; title: string } | null {
  let m = stem.match(/^\d+[A-Za-z][-\s]*(CH\s*\d+)[-\s]*(.*)$/i);
  if (!m) m = stem.match(/^(?:Listening\s+)?CH\s*(\d+)[-\s]*(Practice\s*\d+|Skills?\s*Time|[A-D])$/i);
  if (m) {
    const unit = `CH${m[1].replace(/[^\d]/g, "")}`;
    const rest = (m[2] || "").trim();
    const title = !rest
      ? "Practice"
      : rest.length === 1
        ? `Practice ${rest.toUpperCase()}`
        : /^skills/i.test(rest)
          ? "Skills Time"
          : rest.replace(/\b\w/g, (c) => c.toUpperCase());
    return { unit, title };
  }
  m = stem.match(/^Chapter\s*(\d+)[-\s_]*(.*)$/i);
  if (m) {
    const rest = m[2].trim();
    return {
      unit: `CH${m[1]}`,
      title: rest.length === 1 ? `Practice ${rest.toUpperCase()}` : rest.replace(/\b\w/g, (c) => c.toUpperCase()),
    };
  }
  return null;
}
