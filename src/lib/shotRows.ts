import { useEffect, useMemo, useState, type RefObject } from "react";
import type { Line, Shot } from "../types";
import { activeLineIndex, lineText } from "./lines";

/** A run of printed text rows, in the screenshot's own coordinate space. */
export type Band = { top: number; bottom: number };

const WORK_WIDTH = 800;
const cache = new Map<string, Promise<Band[] | null>>();

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image failed"));
    img.src = src;
  });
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
        let ink = 0;
        const base = y * WORK_WIDTH * 4;
        for (let x = 0; x < WORK_WIDTH; x++) {
          const i = base + x * 4;
          const lum = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
          if (lum < 150) ink++;
        }
        rows[y] = ink;
        if (ink > peak) peak = ink;
      }
      if (peak < 6) return null;

      const threshold = Math.max(6, peak * 0.06);
      const bands: Band[] = [];
      let start = -1;
      let gap = 0;
      for (let y = 0; y < rows.length; y++) {
        if (rows[y] >= threshold) {
          if (start < 0) start = y;
          gap = 0;
        } else if (start >= 0) {
          gap++;
          if (gap > 2) {
            bands.push({ top: (top + start) / scale, bottom: (top + y - gap) / scale });
            start = -1;
            gap = 0;
          }
        }
      }
      if (start >= 0) {
        bands.push({ top: (top + start) / scale, bottom: (top + rows.length - 1) / scale });
      }
      const kept = bands.filter((b) => b.bottom - b.top >= 4);
      return kept.length >= 2 ? kept : null;
    } catch {
      return null;
    }
  })();

  cache.set(key, promise);
  return promise;
}

/**
 * Spread the transcript lines over the detected rows by how much text each
 * one carries. The printed rows are the ground truth for position; the OCR
 * text only tells us how the rows should be divided up.
 */
export function lineBands(lines: Line[], bands: Band[]): Band[] {
  const texts = lines.map(lineText);
  const total = texts.reduce((sum, t) => sum + t.length, 0) || 1;
  const count = bands.length;
  const out: Band[] = [];
  let done = 0;
  for (let i = 0; i < lines.length; i++) {
    const first = Math.min(count - 1, Math.max(0, Math.round((done / total) * count)));
    done += texts[i].length;
    const last = Math.min(count - 1, Math.max(first, Math.round((done / total) * count) - 1));
    out.push({ top: bands[first].top, bottom: bands[last].bottom });
  }
  return out;
}

/**
 * Keep the printed screenshot scrolled to the line that is playing, so a long
 * passage does not have to be hunted through by hand.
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
    () => (bands && lines.length ? lineBands(lines, bands) : null),
    [bands, lines],
  );

  const active = activeLineIndex(lines, time);

  useEffect(() => {
    if (!shot || !ranges || active < 0) return;
    const body = bodyRef.current;
    const svg = svgRef.current;
    if (!body || !svg) return;
    const drawn = svg.getBoundingClientRect().width;
    if (drawn <= 0) return;
    const k = drawn / shot.width;
    const range = ranges[active];
    if (!range) return;
    const centre = ((range.top + range.bottom) / 2 - shot.top) * k;
    body.scrollTo({ top: Math.max(0, centre - body.clientHeight / 2), behavior: "smooth" });
  }, [shot, ranges, active, zoom, bodyRef, svgRef]);

  return { rowsFound: !!bands };
}
