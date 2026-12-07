import type { Line } from "../types";

/** First / last timed word of a line, or null when the line has no timings. */
export function lineStart(line: Line): number | null {
  for (const word of line.words) if (word.s != null) return word.s;
  return null;
}

export function lineEnd(line: Line): number | null {
  for (let i = line.words.length - 1; i >= 0; i--) {
    const e = line.words[i].e;
    if (e != null) return e;
  }
  return null;
}

export function lineText(line: Line): string {
  return line.words.map((w) => w.w).join(" ").trim();
}

/**
 * Which line the playhead is on. Uses "the last line that has already
 * started" rather than "the line whose word contains the playhead", so the
 * answer stays put during the gaps between words instead of flickering.
 */
export function activeLineIndex(lines: Line[], time: number): number {
  let index = -1;
  for (let i = 0; i < lines.length; i++) {
    const start = lineStart(lines[i]);
    if (start == null) continue;
    if (time >= start) index = i;
    else break;
  }
  return index;
}

/** The line to show before anything has been played: the first timed one. */
export function firstLineIndex(lines: Line[]): number {
  for (let i = 0; i < lines.length; i++) if (lineStart(lines[i]) != null) return i;
  return -1;
}
