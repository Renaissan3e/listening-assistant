import type { Content, Summary } from "../types";
import { hasLocal, loadLocal, localSummaries } from "./localStore";

const abs = (path: string) => new URL(path, document.baseURI).href;

/**
 * 和 public/sw.js 里的 DATA 用同一个桶。
 * 正常情况下内容 JSON 由 service worker 缓存；第一次访问时页面还没被接管，
 * 这里就把读到的响应写进同一个桶，断网后照样能切到打开过的练习。
 *
 * 这里的名字必须和 public/sw.js 里的 DATA 一致（现在是 listening-data-v3）。
 * 内容 JSON 改过之后两边一起提版本，否则断网时读到的是旧 JSON。
 */
const CONTENT_CACHE = "listening-data-v6";

const contentCache = new Map<string, Promise<Content>>();

const hasCaches = () => typeof caches !== "undefined";

async function remember(url: string, res: Response) {
  if (!hasCaches()) return;
  if (navigator.serviceWorker?.controller) return; // service worker 已经在管了
  try {
    const cache = await caches.open(CONTENT_CACHE);
    await cache.put(url, res);
  } catch {
    /* 缓存写不进去不影响这一次使用 */
  }
}

async function fromCache(url: string): Promise<Response | undefined> {
  if (!hasCaches()) return undefined;
  try {
    return await caches.match(url);
  } catch {
    return undefined;
  }
}

const offlineMessage = (label: string) =>
  `无法读取${label}：网络不通，本机也没有缓存过它。先联网打开一次，或在备课室点「预下载全部音频」。`;

async function fetchJson<T>(url: string, label: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    const hit = await fromCache(url);
    if (hit) return (await hit.json()) as T;
    throw new Error(offlineMessage(label));
  }
  // service worker 断网且没缓存时会回一个带标记头的 504（见 public/sw.js）
  if (!res.ok) {
    if (res.headers.get("X-La-Offline")) throw new Error(offlineMessage(label));
    throw new Error(`无法读取${label} (${res.status})`);
  }
  const copy = res.clone();
  const data = (await res.json()) as T;
  void remember(url, copy);
  return data;
}

export async function loadIndex(): Promise<Summary[]> {
  const local = await localSummaries();
  let remote: Summary[] = [];
  let failure: unknown = null;
  try {
    remote = await fetchJson<Summary[]>(abs("content/index.json"), "内容索引", {
      cache: "no-cache",
    });
  } catch (err) {
    failure = err;
  }
  // 本机素材不依赖网络：线上的索引读不到时，至少让素材库还能用
  if (failure && local.length === 0) throw failure;
  const merged = new Map(remote.map((item) => [item.id, item]));
  for (const item of local) merged.set(item.id, item);
  return [...merged.values()].sort(
    (a, b) =>
      a.book.localeCompare(b.book, "en") ||
      a.unit.localeCompare(b.unit, "en", { numeric: true }) ||
      a.title.localeCompare(b.title, "en", { numeric: true }),
  );
}

export async function loadContent(id: string): Promise<Content> {
  // 本机导入的同 id 练习覆盖线上版本，重新导入只影响这台设备
  const local = await loadLocal(id);
  if (local) return local;
  let pending = contentCache.get(id);
  if (!pending) {
    pending = fetchJson<Content>(abs(`content/${id}.json`), "内容");
    contentCache.set(id, pending);
    pending.catch(() => contentCache.delete(id));
  }
  return pending;
}

/** 把一条练习的内容 JSON 和原文截图也备到本机（备课室「预下载全部」用）。 */
export async function warmContent(id: string): Promise<void> {
  if (await hasLocal(id)) return; // 本机素材的图本来就在本机
  const content = await loadContent(id);
  const images = new Set<string>();
  for (const question of content.questions) {
    if (question.transcript?.image) images.add(abs(question.transcript.image));
  }
  await Promise.all(
    [...images].map(async (url) => {
      try {
        const res = await fetch(url);
        if (res.ok) await remember(url, res.clone());
      } catch {
        /* 截图拿不到不影响音频预下载 */
      }
    }),
  );
}

export const audioUrl = (path: string) => abs(path);

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}
