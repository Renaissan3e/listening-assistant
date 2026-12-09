/**
 * 浏览器里读原文截图：tesseract.js，中英文都不用，只要英文。
 *
 * 模型和 wasm 都放在 `public/tesseract/`，第一次导入时浏览器下载一次
 * （约 12 MB，之后走 HTTP 缓存 / tesseract 自己的 IndexedDB 缓存），
 * 不依赖任何本地服务。
 *
 * 识别前把整页缩放到 1100px 宽再交给 tesseract：原图 800px 宽时反而
 * 认不全，放大一点准确率高很多。返回的坐标已经换回原图像素。
 */
import { createWorker, type Worker } from "tesseract.js";

export type OcrLine = {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
};

export type OcrPage = {
  /** 按印刷行合并后的行，自上而下。 */
  rows: OcrLine[];
  /** 原图像素尺寸。 */
  width: number;
  height: number;
};

const TESSERACT = "tesseract/";
const WORK_WIDTH = 1100;

const asset = (path: string) => new URL(path, document.baseURI).href;

let workerPromise: Promise<Worker> | null = null;

async function getWorker(onProgress?: (fraction: number) => void): Promise<Worker> {
  if (workerPromise) return workerPromise;
  workerPromise = (async () => {
    const worker = await createWorker("eng", undefined, {
      workerPath: asset(TESSERACT + "worker.min.js"),
      corePath: asset(TESSERACT),
      langPath: asset(TESSERACT).replace(/\/$/, ""),
      gzip: false,
      workerBlobURL: false,
      logger: (message) => {
        if (message.status === "recognizing text") onProgress?.(message.progress);
      },
    });
    await worker.setParameters({
      tessedit_pageseg_mode: "3" as never,
      preserve_interword_spaces: "1",
    });
    return worker;
  })();
  try {
    return await workerPromise;
  } catch (err) {
    workerPromise = null;
    throw err;
  }
}

export async function terminateOcr(): Promise<void> {
  const pending = workerPromise;
  workerPromise = null;
  if (pending) {
    try {
      const worker = await pending;
      await worker.terminate();
    } catch {
      /* 已经坏了就算了 */
    }
  }
}

async function loadBitmap(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file);
    } catch {
      /* 退回到 <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("这张截图打不开"));
      img.src = url;
    });
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}

function drawScaled(image: ImageBitmap | HTMLImageElement): {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  scale: number;
} {
  const sourceWidth = "naturalWidth" in image ? image.naturalWidth : image.width;
  const sourceHeight = "naturalHeight" in image ? image.naturalHeight : image.height;
  const width = Math.min(WORK_WIDTH, Math.max(600, sourceWidth));
  const height = Math.round((sourceHeight * width) / sourceWidth);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器不支持画布");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, width, height);
  return { canvas, width: sourceWidth, height: sourceHeight, scale: sourceWidth / width };
}

type LineLike = { text: string; bbox: { x0: number; y0: number; x1: number; y1: number } };
type BlockLike = { paragraphs?: { lines?: LineLike[] }[] };

/** 把同一印刷行里被 tesseract 切开的几段并回一行。 */
function mergeRows(lines: LineLike[]): OcrLine[] {
  const sorted = [...lines]
    .filter((line) => line.text.trim())
    .sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
  const rows: OcrLine[] = [];
  for (const line of sorted) {
    const height = line.bbox.y1 - line.bbox.y0;
    const hit = rows.find(
      (row) =>
        Math.min(row.y1, line.bbox.y1) - Math.max(row.y0, line.bbox.y0) > 0.5 * height,
    );
    if (!hit) {
      rows.push({ ...line.bbox, text: line.text.trim() });
      continue;
    }
    // 同一行：按 x 顺序拼起来
    const pieces = [
      { x: hit.x0, text: hit.text },
      { x: line.bbox.x0, text: line.text.trim() },
    ].sort((a, b) => a.x - b.x);
    hit.text = pieces.map((piece) => piece.text).join(" ").replace(/\s{2,}/g, " ").trim();
    hit.x0 = Math.min(hit.x0, line.bbox.x0);
    hit.x1 = Math.max(hit.x1, line.bbox.x1);
    hit.y0 = Math.min(hit.y0, line.bbox.y0);
    hit.y1 = Math.max(hit.y1, line.bbox.y1);
  }
  rows.sort((a, b) => a.y0 - b.y0);
  return rows;
}

export async function recognizePage(
  file: Blob,
  onProgress?: (fraction: number) => void,
): Promise<OcrPage> {
  const worker = await getWorker();
  const image = await loadBitmap(file);
  const { canvas, width, height, scale } = drawScaled(image);
  if ("close" in image) image.close();

  let data: { blocks?: BlockLike[] | null };
  try {
    const result = await worker.recognize(canvas, {}, { blocks: true, text: false });
    data = result.data as unknown as { blocks?: BlockLike[] | null };
  } catch (err) {
    throw new Error(
      "原文截图识别失败：" + (err instanceof Error ? err.message : String(err)),
    );
  }

  const lines: LineLike[] = [];
  for (const block of data.blocks ?? []) {
    for (const paragraph of block.paragraphs ?? []) {
      for (const line of paragraph.lines ?? []) lines.push(line);
    }
  }
  // 坐标换回原图
  const scaled = lines.map((line) => ({
    text: line.text,
    bbox: {
      x0: line.bbox.x0 * scale,
      y0: line.bbox.y0 * scale,
      x1: line.bbox.x1 * scale,
      y1: line.bbox.y1 * scale,
    },
  }));
  const rows = mergeRows(scaled);
  onProgress?.(1);
  return { rows, width, height };
}

/** 读一张图片的像素尺寸（答案页只需要尺寸，不做识别）。 */
export async function imageSize(file: Blob): Promise<{ width: number; height: number }> {
  const image = await loadBitmap(file);
  const size = {
    width: "naturalWidth" in image ? image.naturalWidth : image.width,
    height: "naturalHeight" in image ? image.naturalHeight : image.height,
  };
  if ("close" in image) image.close();
  return size;
}
