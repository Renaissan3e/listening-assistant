/**
 * Audio cache: keeps the whole mp3 in IndexedDB so a classroom can keep
 * playing when the network drops.
 *
 * Caching the <audio> requests directly is not possible (they are 206 range
 * responses), so we fetch the file once as a blob and play it from an object
 * URL. Same bytes, no range requests, works offline.
 *
 * 写入必须"写完再读回来核对"才算成功：只有真的存进 IndexedDB 的音频才允许
 * 界面上显示"已下载到本机"。配额满、隐私模式这类失败要如实报出来，不能吞。
 */

const DB_NAME = "listening-audio";
const STORE = "files";
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("本机存储被另一个页面占用"));
  });
}

function readBlob(key: string): Promise<Blob | undefined> {
  return openDb().then(
    (db) =>
      new Promise<Blob | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE, "readonly");
        const req = tx.objectStore(STORE).get(key);
        req.onsuccess = () => resolve(req.result as Blob | undefined);
        req.onerror = () => reject(req.error);
        tx.oncomplete = () => db.close();
        tx.onabort = () => reject(tx.error);
      }),
  );
}

function writeBlob(key: string, blob: Blob): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).put(blob, key);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      }),
  );
}

/** 写入并读回核对：put 成功不等于真的存下来了（配额满时事务可能直接失败）。 */
async function writeAndVerify(key: string, blob: Blob): Promise<void> {
  await writeBlob(key, blob);
  const back = await readBlob(key);
  if (!back || back.size !== blob.size) throw new Error("写入后读回不一致");
}

function describeStoreError(err: unknown): string {
  const name =
    err instanceof DOMException ? err.name : ((err as { name?: string } | null)?.name ?? "");
  if (name === "QuotaExceededError") return "本机存储空间已满";
  if (name === "SecurityError" || name === "InvalidStateError")
    return "浏览器不允许写入本机存储（隐私模式？）";
  return "写入本机存储失败";
}

export type CachedAudio = {
  url: string;
  fromCache: boolean;
  /** true 只有一种情况：这条音频确实躺在 IndexedDB 里（写完读回核对过）。 */
  stored: boolean;
  /** 没存进去时的原因；存进去了就是 null。 */
  storeError: string | null;
};

export type CacheNotice = { tone: "error" | "warn"; text: string };

const listeners = new Set<(notice: CacheNotice) => void>();

/** 订阅"音频没能存到本机"这类提示（main.tsx 挂一条横幅）。 */
export function onCacheNotice(fn: (notice: CacheNotice) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function notifyCache(notice: CacheNotice) {
  for (const fn of listeners) fn(notice);
}

/** 这条音频已经在本机了吗？（不下载） */
export async function isCached(url: string): Promise<boolean> {
  if (url.startsWith("blob:")) return true; // 本机素材：字节已经在 IndexedDB 里
  try {
    const hit = await readBlob(url);
    return Boolean(hit && hit.size > 0);
  } catch {
    return false;
  }
}

type Loaded = { blob: Blob; fromCache: boolean; stored: boolean; storeError: string | null };

async function load(url: string, onProgress?: (fraction: number) => void): Promise<Loaded> {
  if (url.startsWith("blob:")) {
    // 本机素材的音频是对象 URL，再往 IndexedDB 写一份就是双倍占用
    const blob = await (await fetch(url)).blob();
    onProgress?.(1);
    return { blob, fromCache: true, stored: true, storeError: null };
  }
  try {
    const hit = await readBlob(url);
    if (hit && hit.size > 0) {
      return { blob: hit, fromCache: true, stored: true, storeError: null };
    }
  } catch {
    /* private mode, blocked, ... 读不到就当没有缓存，走网络 */
  }

  const res = await fetch(url);
  if (!res.ok) throw new Error(`音频下载失败 (${res.status})`);
  const total = Number(res.headers.get("content-length") || 0);

  let blob: Blob;
  if (!res.body || !total) {
    blob = await res.blob();
    onProgress?.(1);
  } else {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      onProgress?.(Math.min(1, received / total));
    }
    blob = new Blob(chunks as BlobPart[], { type: "audio/mpeg" });
  }

  let stored = false;
  let storeError: string | null = null;
  try {
    await writeAndVerify(url, blob);
    stored = true;
  } catch (err) {
    storeError = describeStoreError(err);
  }
  return { blob, fromCache: false, stored, storeError };
}

/** 给播放器用：返回可直接喂给 <audio> 的 object URL。 */
export async function ensureCached(
  url: string,
  onProgress?: (fraction: number) => void,
): Promise<CachedAudio> {
  const loaded = await load(url, onProgress);
  return {
    url: URL.createObjectURL(loaded.blob),
    fromCache: loaded.fromCache,
    stored: loaded.stored,
    storeError: loaded.storeError,
  };
}

/** 给备课室"预下载全部"用：只要存进本机，不建 object URL（省内存）。 */
export async function warmAudio(
  url: string,
  onProgress?: (fraction: number) => void,
): Promise<Omit<CachedAudio, "url">> {
  const loaded = await load(url, onProgress);
  return {
    fromCache: loaded.fromCache,
    stored: loaded.stored,
    storeError: loaded.storeError,
  };
}
