/**
 * 从原文截图的行里切出每道题的原文区域。
 *
 * 和 `tools/prepare/lib_ocr.py` 一样，锚点是印刷的 "(beep) (8-second pause)"：
 * 它和音频里的答题留白一一对应。标记有时被 OCR 折成两行（"(beep)" 在行尾，
 * "(8-second pause)" 在下一行），所以检测时把相邻两行拼起来看。
 *
 * 分段数对不上音频时不要硬切：整页原文一起给每道题，讲评页照样能看，
 * 只是不分段。宁可多显示，不要让裁切框切掉真正的原文。
 */
import type { OcrLine } from "./ocr";

const MARK =
  /(?:\(\s*beep\s*\)|\bbeep\b)[^\n]{0,24}?(?:[6-9]|\d{2,})\s*-?\s*second\s*(?:pause|music)/i;
const BEEP = /\bbeep\b/i;
const TITLE = /^(practice|part|unit|chapter|skills?)\s*[a-z0-9]*$/i;
const INSTRUCTION =
  /\b(listen|you now have|seconds? to|note sheet|music|will begin|check your answers|hear a beep|blacken|tick|complete|study the questions|fill in)\b/i;
const NARRATOR_INSTRUCTION =
  /^\[?\s*(narrator|announcer)\b[^:]{0,22}:.*\b(listen|hear a beep|will begin|answer the questions?)\b/i;

const GROUP = /questions\s*(\d+)\s*(?:and|to|&|-|–)\s*(\d+)/i;

/**
 * 整篇只有一次答题留白、印刷页又不印题号的练习：题号只能人工给出。
 * 和 tools/prepare/lib_covers.py 的 WHOLE_EXERCISE 保持一致。
 */
export const WHOLE_EXERCISE: Record<string, number[]> = {
  "leap-5a-ch6-practice-1": [1, 2, 3, 4, 5, 6],
};

/** 行下标：每道题的答题留白结束在哪些行。 */
export function findMarkers(rows: OcrLine[]): number[] {
  const found: number[] = [];
  let i = 0;
  while (i < rows.length) {
    if (MARK.test(rows[i].text)) {
      found.push(i);
      i += 1;
      continue;
    }
    if (
      i + 1 < rows.length &&
      BEEP.test(rows[i].text) &&
      MARK.test(rows[i].text + " " + rows[i + 1].text)
    ) {
      found.push(i + 1);
      i += 2;
      continue;
    }
    i += 1;
  }
  return found;
}

/** 标题和指令行之后、正文从哪一行开始。 */
export function passageStart(rows: OcrLine[], firstMarker: number): number {
  let i = 0;
  while (i < firstMarker) {
    const text = rows[i].text.trim();
    if (text.length < 4 || TITLE.test(text) || INSTRUCTION.test(text)) {
      i += 1;
      continue;
    }
    break;
  }
  return i >= firstMarker ? 0 : i;
}

/** 每道题的印刷行；没有标记时给整页正文。 */
export function buildSegments(
  rows: OcrLine[],
  markers: number[],
): { segments: OcrLine[][]; fallback: boolean } {
  if (markers.length === 0) {
    return { segments: [], fallback: true };
  }
  const start = passageStart(rows, markers[0]);
  const segments: OcrLine[][] = [];
  let from = start;
  for (const marker of markers) {
    const segment = rows.slice(from, marker + 1);
    // 段首若是「Now listen again…」这类旁白指令，不属于原文
    while (segment.length > 1 && NARRATOR_INSTRUCTION.test(segment[0].text)) {
      segment.shift();
    }
    segments.push(segment);
    from = marker + 1;
  }
  return { segments, fallback: false };
}

export type Crop = { top: number; bottom: number };

const PAD = 3;

export function cropFor(rows: OcrLine[], pageHeight: number): Crop {
  const first = rows[0];
  const last = rows[rows.length - 1];
  return {
    top: Math.max(0, first.y0 - PAD),
    bottom: Math.min(pageHeight, last.y1 + PAD),
  };
}

/** 相邻两题的框不要重叠：在上一段最后一行和下一段第一行之间取中点。 */
export function resolveOverlaps(segments: OcrLine[][], crops: Crop[]): Crop[] {
  const out = crops.map((crop) => ({ ...crop }));
  for (let i = 0; i + 1 < segments.length; i++) {
    const aLast = segments[i][segments[i].length - 1];
    const bFirst = segments[i + 1][0];
    if (out[i].bottom <= out[i + 1].top) continue;
    if (aLast.y1 >= bFirst.y0) continue; // 印刷行本身交错，交给人工看
    const mid = Math.round((aLast.y1 + bFirst.y0) / 2);
    out[i].bottom = mid;
    out[i + 1].top = mid;
  }
  return out;
}

/** 本段文字里印着的题号范围，比如 "Questions 1 and 2" -> [1, 2]。 */
export function coversFromText(text: string): number[] | null {
  const match = GROUP.exec(text);
  if (!match) return null;
  const first = Number(match[1]);
  const last = Number(match[2]);
  if (!(first > 0 && first <= last && last - first < 50)) return null;
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

/** 整页正文的范围（分段失败时用）。 */
export function passageRegion(
  rows: OcrLine[],
  markers: number[],
): { top: number; bottom: number } {
  const start = markers.length ? passageStart(rows, markers[0]) : 0;
  const body = rows.slice(start);
  if (body.length === 0) return { top: 0, bottom: 0 };
  const first = body[0];
  const last = body[body.length - 1];
  return { top: Math.max(0, first.y0 - PAD), bottom: last.y1 + PAD };
}
