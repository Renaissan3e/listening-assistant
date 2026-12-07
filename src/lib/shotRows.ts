import { useEffect, useMemo, useState, type RefObject } from "react";
import type { Line, Shot } from "../types";

/** A run of printed text rows, in the screenshot's own coordinate space. */
export type Band = {
  top: number;
  bottom: number;
  /** ink extent of the row, speaker label included */
  left: number;
  right: number;
  /** where the spoken text starts, i.e. after the "Host :" label */
  textLeft: number;
};

const WORK_WIDTH = 800;
/** A gap this wide (in work pixels) early in a row is the speaker label, not a word space. */
const LABEL_GAP = 12;
const cache = new Map<string, Promise<Band[] | null>>();

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image failed"));
    img.src = src;
  });
}

function ink(data: Uint8ClampedArray, i: number): boolean {
  return data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114 < 150;
}

/** First column after the speaker label, or the row's own left edge. */
function textStart(columns: Uint16Array, left: number, right: number): number {
  const limit = left + Math.round((right - left) * 0.4);
  let run = 0;
  for (let x = left; x <= limit; x++) {
    if (columns[x] === 0) {
      run++;
      if (run >= LABEL_GAP) return x + 1;
    } else {
      run = 0;
    }
  }
  return left;
}

/**
 * Find the printed text rows inside a screenshot crop by looking at how much
 * ink each pixel row carries. Works on the picture itself, so it does not
 * depend on the OCR having told us where anything is.
 */
export function detectRows(src: string, shot: Shot): Promise<Band[] | null> {
  const key = `${src}|${shot.top}|${shot.bottom}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const promise = (async (): Promise<Band[] | null> => {
    try {
      const img = await loadImage(src);
      const scale = WORK_WIDTH / shot.width;
      const workHeight = Math.max(1, Math.round(shot.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = WORK_WIDTH;
      canvas.height = workHeight;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, WORK_WIDTH, workHeight);

      const top = Math.max(0, Math.round(shot.top * scale));
      const bottom = Math.min(workHeight, Math.round(shot.bottom * scale));
      if (bottom - top < 8) return null;

      const data = ctx.getImageData(0, top, WORK_WIDTH, bottom - top).data;
      const rows: number[] = new Array(bottom - top);
      let peak = 0;
      for (let y = 0; y < rows.length; y++) {
        let count = 0;
        const base = y * WORK_WIDTH * 4;
        for (let x = 0; x < WORK_WIDTH; x++) {
          if (ink(data, base + x * 4)) count++;
        }
        rows[y] = count;
        if (count > peak) peak = count;
      }
      if (peak < 6) return null;

      const threshold = Math.max(6, peak * 0.06);
      const raw: { y0: number; y1: number }[] = [];
      let start = -1;
      let gap = 0;
      for (let y = 0; y < rows.length; y++) {
        if (rows[y] >= threshold) {
          if (start < 0) start = y;
          gap = 0;
        } else if (start >= 0) {
          gap++;
          if (gap > 2) {
            raw.push({ y0: start, y1: y - gap });
            start = -1;
            gap = 0;
          }
        }
      }
      if (start >= 0) raw.push({ y0: start, y1: rows.length - 1 });
      const kept = raw.filter((b) => (b.y1 - b.y0) / scale >= 4);
      if (kept.length < 2) return null;

      const bands: Band[] = kept.map((b) => {
        const columns = new Uint16Array(WORK_WIDTH);
        for (let y = b.y0; y <= b.y1; y++) {
          const base = y * WORK_WIDTH * 4;
          for (let x = 0; x < WORK_WIDTH; x++) {
            if (ink(data, base + x * 4)) columns[x]++;
          }
        }
        let left = 0;
        while (left < WORK_WIDTH && columns[left] === 0) left++;
        let right = WORK_WIDTH - 1;
        while (right > left && columns[right] === 0) right--;
        return {
          top: (top + b.y0) / scale,
          bottom: (top + b.y1) / scale,
          left: left / scale,
          right: right / scale,
          textLeft: textStart(columns, left, right) / scale,
        };
      });
      return bands;
    } catch {
      return null;
    }
  })();

  cache.set(key, promise);
  return promise;
}

/**
 * Which printed rows each spoken line occupies: every line takes a run of
 * consecutive rows, and the runs cover the rows in order. The split is the one
 * where each line's share of the characters best matches the share of the
 * printed width its rows carry.
 */
function lineGroups(
  lineChars: number[],
  caps: number[],
  totalChars: number,
  totalCap: number,
): number[][] {
  const spoken = lineChars.map((n, i) => ({ n, i })).filter((x) => x.n > 0);
  const L = spoken.length;
  const B = caps.length;
  const fallback = (): number[][] => {
    const groups: number[][] = lineChars.map(() => []);
    spoken.forEach((x, k) => {
      groups[x.i] = [Math.min(Math.max(0, B - 1), k)];
    });
    return groups.map((g) => (g.length ? g : [0]));
  };
  if (L === 0 || B === 0) return lineChars.map(() => [0]);
  if (L > B) return fallback();

  const prefix = [0];
  for (const c of caps) prefix.push(prefix[prefix.length - 1] + c);
  const best: number[][] = Array.from({ length: L + 1 }, () => new Array(B + 1).fill(Infinity));
  const from: number[][] = Array.from({ length: L + 1 }, () => new Array(B + 1).fill(-1));
  best[0][0] = 0;
  for (let i = 1; i <= L; i++) {
    for (let j = i; j <= B; j++) {
      for (let k = i - 1; k < j; k++) {
        if (best[i - 1][k] === Infinity) continue;
        const expected = ((prefix[j] - prefix[k]) / totalCap) * totalChars;
        const d = spoken[i - 1].n - expected;
        const cost = best[i - 1][k] + d * d;
        if (cost < best[i][j]) {
          best[i][j] = cost;
          from[i][j] = k;
        }
      }
    }
  }
  if (best[L][B] === Infinity) return fallback();

  const groups: number[][] = lineChars.map(() => []);
  let j = B;
  for (let i = L; i >= 1; i--) {
    const k = from[i][j];
    const rows: number[] = [];
    for (let r = k; r < j; r++) rows.push(r);
    groups[spoken[i - 1].i] = rows;
    j = k;
  }
  return groups.map((g) => (g.length ? g : [0]));
}

/**
 * Give every transcript word a place on the printed page. The printed rows are
 * the ground truth for position; the OCR text only tells us how the rows should
 * be divided up.
 *
 * A spoken line is printed on one row, or wrapped over two or three, so the
 * lines are matched to runs of rows first, and only then are the words spread
 * over those rows and across each row by how many characters they carry.
 */
export function wordRects(lines: Line[], bands: Band[]): Band[] {
  const lengths: number[] = [];
  for (const line of lines) {
    for (const word of line.words) lengths.push((word.w ?? "").length + 1);
  }

  // How much text a printed row can carry is its text width.
  const caps = bands.map((b) => Math.max(1, b.right - b.textLeft));
  const totalCap = caps.reduce((sum, n) => sum + n, 0) || 1;
  const lineChars = lines.map((line) =>
    line.words.reduce((sum, w) => sum + (w.w ?? "").length + 1, 0),
  );
  const totalChars = lineChars.reduce((sum, n) => sum + n, 0) || 1;
  const groups = lineGroups(lineChars, caps, totalChars, totalCap);

  const rowOf: number[] = [];
  const out: Band[] = [];
  lines.forEach((line, li) => {
    const group = groups[li];
    const chars = lineChars[li] || 1;
    const groupCap = group.reduce((sum, b) => sum + caps[b], 0) || 1;
    let done = 0;
    for (const word of line.words) {
      const length = (word.w ?? "").length + 1;
      let row = group[group.length - 1];
      if (group.length > 1) {
        const at = ((done + length / 2) / chars) * groupCap;
        let acc = 0;
        for (const b of group) {
          acc += caps[b];
          if (at <= acc) {
            row = b;
            break;
          }
        }
      }
      rowOf.push(row);
      out.push(bands[row]);
      done += length;
    }
  });

  // Inside a printed row the words are laid out left to right, so a word's
  // place is the share of that row's characters that come before it.
  const perRow = new Map<number, number[]>();
  rowOf.forEach((row, i) => {
    const list = perRow.get(row);
    if (list) list.push(i);
    else perRow.set(row, [i]);
  });
  for (const [row, indices] of perRow) {
    const band = bands[row];
    const rowChars = indices.reduce((sum, i) => sum + lengths[i], 0) || 1;
    const span = Math.max(1, band.right - band.textLeft);
    let before = 0;
    for (const i of indices) {
      out[i] = {
        ...band,
        left: band.textLeft + (before / rowChars) * span,
        right: band.textLeft + ((before + lengths[i]) / rowChars) * span,
      };
      before += lengths[i];
    }
  }
  return out;
}

/** Index of the last word that has already started, in reading order. */
export function currentWordIndex(lines: Line[], time: number): number {
  let index = -1;
  let flat = 0;
  for (const line of lines) {
    for (const word of line.words) {
      if (word.s != null && time >= word.s) index = flat;
      flat++;
    }
  }
  return index;
}

/**
 * The part of a scroll container's content box that is actually on screen: its
 * own padding box, cut down by every ancestor that clips, and by the window.
 * A panel squeezed by a short window shows less than its own clientHeight.
 */
function scrollport(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  let top = r.top + parseFloat(cs.paddingTop || "0");
  let bottom = r.bottom - parseFloat(cs.paddingBottom || "0");
  let left = r.left + parseFloat(cs.paddingLeft || "0");
  let right = r.right - parseFloat(cs.paddingRight || "0");
  let node = el.parentElement;
  while (node) {
    const s = getComputedStyle(node);
    if (s.overflow !== "visible" || s.overflowX !== "visible" || s.overflowY !== "visible") {
      const pr = node.getBoundingClientRect();
      top = Math.max(top, pr.top);
      bottom = Math.min(bottom, pr.bottom);
      left = Math.max(left, pr.left);
      right = Math.min(right, pr.right);
    }
    node = node.parentElement;
  }
  top = Math.max(top, 0);
  left = Math.max(left, 0);
  bottom = Math.min(bottom, window.innerHeight);
  right = Math.min(right, window.innerWidth);
  if (bottom <= top || right <= left) return { top, bottom: top + 1, left, right: left + 1 };
  return { top, bottom, left, right };
}

/**
 * Keep the printed screenshot scrolled to the word that is playing, so a long
 * passage does not have to be hunted through by hand. At 1.5× and 2× the page
 * is wider than its panel, so the word is followed sideways as well.
 */
export function useShotFollow(
  shot: Shot | undefined,
  lines: Line[],
  time: number,
  bodyRef: RefObject<HTMLElement | null>,
  svgRef: RefObject<SVGSVGElement | null>,
  zoom: number,
) {
  const [bands, setBands] = useState<Band[] | null>(null);

  useEffect(() => {
    let alive = true;
    setBands(null);
    if (!shot) return;
    detectRows(new URL(shot.image, document.baseURI).href, shot).then((found) => {
      if (alive) setBands(found);
    });
    return () => {
      alive = false;
    };
  }, [shot]);

  const ranges = useMemo(
    () => (bands && lines.length ? wordRects(lines, bands) : null),
    [bands, lines],
  );

  const word = currentWordIndex(lines, time);

  useEffect(() => {
    if (!shot || !ranges) return;
    const body = bodyRef.current;
    const svg = svgRef.current;
    if (!body || !svg) return;
    const drawn = svg.getBoundingClientRect();
    if (drawn.width <= 0) return;
    const k = drawn.width / shot.width;
    const target = word < 0 ? null : ranges[word];
    if (!target) {
      body.scrollTo({ top: 0, left: 0, behavior: "smooth" });
      return;
    }
    const port = scrollport(body);
    const x0 = drawn.left + target.left * k;
    const x1 = drawn.left + target.right * k;
    const y0 = drawn.top + (target.top - shot.top) * k;
    const y1 = drawn.top + (target.bottom - shot.top) * k;
    const maxLeft = body.scrollWidth - body.clientWidth;
    const maxTop = body.scrollHeight - body.clientHeight;

    // Sideways: only move when the word is not comfortably inside what is
    // visible, so a line that already fits does not slide around.
    const margin = (port.right - port.left) * 0.12;
    let left = body.scrollLeft;
    if (maxLeft > 0 && (x0 < port.left + margin || x1 > port.right - margin)) {
      left = body.scrollLeft + (x0 + x1) / 2 - (port.left + port.right) / 2;
    }
    const top = body.scrollTop + (y0 + y1) / 2 - (port.top + port.bottom) / 2;
    body.scrollTo({
      top: Math.min(maxTop, Math.max(0, top)),
      left: Math.min(maxLeft, Math.max(0, left)),
      behavior: "smooth",
    });
  }, [shot, ranges, word, zoom, bodyRef, svgRef]);

  return { rowsFound: !!bands };
}
