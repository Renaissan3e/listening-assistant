import type { Content, Summary } from "../types";

const abs = (path: string) => new URL(path, document.baseURI).href;

const contentCache = new Map<string, Promise<Content>>();

export async function loadIndex(): Promise<Summary[]> {
  const res = await fetch(abs("content/index.json"), { cache: "no-cache" });
  if (!res.ok) throw new Error(`无法读取内容索引 (${res.status})`);
  return res.json();
}

export function loadContent(id: string): Promise<Content> {
  let pending = contentCache.get(id);
  if (!pending) {
    pending = fetch(abs(`content/${id}.json`)).then((res) => {
      if (!res.ok) throw new Error(`无法读取内容 (${res.status})`);
      return res.json() as Promise<Content>;
    });
    contentCache.set(id, pending);
    pending.catch(() => contentCache.delete(id));
  }
  return pending;
}

export const audioUrl = (path: string) => abs(path);

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}
