/**
 * Audio cache: keeps the whole mp3 in IndexedDB so a classroom can keep
 * playing when the network drops.
 *
 * Caching the <audio> requests directly is not possible (they are 206 range
 * responses), so we fetch the file once as a blob and play it from an object
 * URL. Same bytes, no range requests, works offline.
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
      }),
  );
}

export type CachedAudio = { url: string; fromCache: boolean };

export async function ensureCached(
  url: string,
  onProgress?: (fraction: number) => void,
): Promise<CachedAudio> {
  try {
    const hit = await readBlob(url);
    if (hit) return { url: URL.createObjectURL(hit), fromCache: true };
  } catch {
    /* private mode, quota, ... fall through to the network */
  }

  const res = await fetch(url);
  if (!res.ok) throw new Error(`音频下载失败 (${res.status})`);
  const total = Number(res.headers.get("content-length") || 0);

  let blob: Blob;
  if (!res.body || !total) {
    blob = await res.blob();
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

  try {
    await writeBlob(url, blob);
  } catch {
    /* storage full or blocked: still playable this session */
  }
  return { url: URL.createObjectURL(blob), fromCache: false };
}
