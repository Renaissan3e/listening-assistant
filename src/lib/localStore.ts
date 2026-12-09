/**
 * 本机素材库：这一台设备自己导入的练习。
 *
 * 音频、答案截图、原文截图都按 Blob 存在 IndexedDB 里，内容 JSON 也在这里；
 * 线上仓库里的那 27 条练习不受影响，仍然从 `public/` 读。两边同 id 时本机优先，
 * 所以重新导入一条已有练习只会覆盖这台设备上的版本。
 *
 * 页面里图片和音频都要一个能直接用的 URL，所以读出来的时候把路径换成
 * `blob:` 对象 URL。对象 URL 按路径缓存，重新导入/删除时要先 revoke，
 * 否则页面会继续显示旧图。
 */
import type { Content, Summary } from "../types";

const DB_NAME = "listening-local";
const DB_VERSION = 1;
const CONTENTS = "contents";
const FILES = "files";

type LocalRecord = {
  id: string;
  content: Content;
  addedAt: number;
  note?: string;
  /** 响度轮廓（0–100 的 240 段），给「第 1 题起点」那条波形用。 */
  envelope?: number[];
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(CONTENTS)) {
        db.createObjectStore(CONTENTS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(FILES)) db.createObjectStore(FILES);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("本机存储被另一个页面占用"));
  });
  return dbPromise;
}

function describeStoreError(err: unknown): string {
  const name =
    err instanceof DOMException ? err.name : ((err as { name?: string } | null)?.name ?? "");
  if (name === "QuotaExceededError") return "本机存储空间已满";
  if (name === "SecurityError" || name === "InvalidStateError") {
    return "浏览器不允许写入本机存储（隐私模式？）";
  }
  return "写入本机存储失败";
}

async function putBlob(key: string, blob: Blob): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(FILES, "readwrite");
    tx.objectStore(FILES).put(blob, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  // put 成功不等于真的存下来了：读回大小核对一次
  const back = await readBlob(key);
  if (!back || back.size !== blob.size) throw new Error("写入后读回不一致");
}

function readBlob(key: string): Promise<Blob | undefined> {
  return openDb().then(
    (db) =>
      new Promise<Blob | undefined>((resolve, reject) => {
        const tx = db.transaction(FILES, "readonly");
        const req = tx.objectStore(FILES).get(key);
        req.onsuccess = () => resolve(req.result as Blob | undefined);
        req.onerror = () => reject(req.error);
      }),
  );
}

function deleteBlobs(keys: string[]): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(FILES, "readwrite");
        for (const key of keys) tx.objectStore(FILES).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      }),
  );
}

function readRecord(id: string): Promise<LocalRecord | undefined> {
  return openDb().then(
    (db) =>
      new Promise<LocalRecord | undefined>((resolve, reject) => {
        const tx = db.transaction(CONTENTS, "readonly");
        const req = tx.objectStore(CONTENTS).get(id);
        req.onsuccess = () => resolve(req.result as LocalRecord | undefined);
        req.onerror = () => reject(req.error);
      }),
  );
}

function allRecords(): Promise<LocalRecord[]> {
  return openDb().then(
    (db) =>
      new Promise<LocalRecord[]>((resolve, reject) => {
        const tx = db.transaction(CONTENTS, "readonly");
        const req = tx.objectStore(CONTENTS).getAll();
        req.onsuccess = () => resolve((req.result ?? []) as LocalRecord[]);
        req.onerror = () => reject(req.error);
      }),
  );
}

function putRecord(record: LocalRecord): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(CONTENTS, "readwrite");
        tx.objectStore(CONTENTS).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      }),
  );
}

function removeRecord(id: string): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(CONTENTS, "readwrite");
        tx.objectStore(CONTENTS).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      }),
  );
}

/** 一条内容用到的所有本机文件（路径就是 JSON 里写的相对路径）。 */
export function contentFiles(content: Content): string[] {
  const files = [content.audio];
  if (content.sheet) files.push(content.sheet.image);
  for (const question of content.questions) {
    if (question.transcript) files.push(question.transcript.image);
  }
  return [...new Set(files)];
}

const urls = new Map<string, string>();

function revoke(paths: string[]) {
  for (const path of paths) {
    const url = urls.get(path);
    if (url) {
      URL.revokeObjectURL(url);
      urls.delete(path);
    }
  }
}

async function objectUrl(path: string): Promise<string> {
  const hit = urls.get(path);
  if (hit) return hit;
  const blob = await readBlob(path);
  if (!blob) return new URL(path, document.baseURI).href;
  const url = URL.createObjectURL(blob);
  urls.set(path, url);
  return url;
}

async function hydrate(content: Content): Promise<Content> {
  const copy: Content = { ...content, audio: await objectUrl(content.audio) };
  if (content.sheet) {
    copy.sheet = { ...content.sheet, image: await objectUrl(content.sheet.image) };
  }
  copy.questions = await Promise.all(
    content.questions.map(async (question) =>
      question.transcript
        ? {
            ...question,
            transcript: {
              ...question.transcript,
              image: await objectUrl(question.transcript.image),
            },
          }
        : question,
    ),
  );
  return copy;
}

export type LocalFiles = {
  audio: Blob;
  sheet?: Blob;
  source?: Blob;
};

/** 写文件再写内容：内容最后写，半途失败不会在素材库里留下坏条目。 */
export async function saveLocal(
  content: Content,
  files: LocalFiles,
  note?: string,
  envelope?: number[],
): Promise<void> {
  const paths = contentFiles(content);
  const previous = await readRecord(content.id);
  try {
    const blobs: [string, Blob][] = [[content.audio, files.audio]];
    if (content.sheet && files.sheet) blobs.push([content.sheet.image, files.sheet]);
    const source = content.questions[0]?.transcript;
    if (source && files.source) blobs.push([source.image, files.source]);
    // 先按新文件写，再清掉同一条练习不再用到的旧文件
    for (const [key, blob] of blobs) await putBlob(key, blob);
    revoke(paths);
    if (previous) {
      const stale = contentFiles(previous.content).filter((path) => !paths.includes(path));
      if (stale.length) {
        await deleteBlobs(stale);
        revoke(stale);
      }
    }
  } catch (err) {
    throw new Error(describeStoreError(err));
  }
  await putRecord({ id: content.id, content, addedAt: Date.now(), note, envelope });
  try {
    void navigator.storage?.persist?.();
  } catch {
    /* 不让浏览器常驻存储也不影响这次导入 */
  }
}

export async function loadLocal(id: string): Promise<Content | null> {
  const record = await readRecord(id);
  return record ? hydrate(record.content) : null;
}

export async function hasLocal(id: string): Promise<boolean> {
  return Boolean(await readRecord(id));
}

/** 只改文字类字段（覆盖题号、第 1 题起点），不动文件。 */
export async function patchLocalQuestions(
  id: string,
  edits: { no: number; from?: number; covers?: number[] }[],
): Promise<void> {
  const record = await readRecord(id);
  if (!record) return;
  const byNo = new Map(edits.map((edit) => [edit.no, edit]));
  const content: Content = {
    ...record.content,
    questions: record.content.questions.map((question) => {
      const edit = byNo.get(question.no);
      if (!edit) return question;
      const next = { ...question };
      if (edit.from != null) next.from = edit.from;
      if (edit.covers) next.covers = edit.covers;
      else delete next.covers;
      return next;
    }),
  };
  await putRecord({ ...record, content });
}

export async function deleteLocal(id: string): Promise<void> {
  const record = await readRecord(id);
  if (record) {
    const paths = contentFiles(record.content);
    await deleteBlobs(paths);
    revoke(paths);
  }
  await removeRecord(id);
}

function toSummary(record: LocalRecord): Summary {
  const content = record.content;
  return {
    id: content.id,
    book: content.book,
    unit: content.unit,
    title: content.title,
    subtitle: content.subtitle,
    questionCount: content.questions.length,
    duration: content.duration,
    audio: content.audio,
    local: true,
    localNote: record.note,
    firstFrom: content.questions[0]?.from,
    firstBeep: content.questions[0]?.beep,
    envelope: record.envelope,
  };
}

export async function localSummaries(): Promise<Summary[]> {
  try {
    return (await allRecords()).map(toSummary);
  } catch {
    return [];
  }
}

export async function localCount(): Promise<number> {
  try {
    return (await allRecords()).length;
  } catch {
    return 0;
  }
}

/** 本机占用了多少（含浏览器给本站的估算值）。 */
export async function localUsage(): Promise<{ usage: number; quota: number } | null> {
  try {
    const estimate = await navigator.storage?.estimate?.();
    if (!estimate) return null;
    return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0 };
  } catch {
    return null;
  }
}
