/**
 * 文件名解析与配对。规则和 tools/prepare/batch.py 一致，这样同一批素材
 * 无论用哪一个工具导入，生成的 id 都相同。
 */

export type ParsedName = { unit: string; title: string; rest: string };

export function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** "5B-CH2 B" / "Chapter6-A" / "Listening CH6-Practice 1" -> 单元 + 标题 */
export function parseName(stem: string): ParsedName | null {
  const s = stem.trim();
  let unit = "";
  let rest = "";

  let m = s.match(/^(\d+[A-Za-z])[-\s]*(CH\s*\d+)(?:[-\s]*(.*))?$/i);
  if (m) {
    unit = m[2].replace(/\s+/g, "").toUpperCase();
    rest = (m[3] ?? "").trim();
  } else {
    m = s.match(/^(?:Listening\s+)?CH\s*(\d+)\s*[-\s]*(Practice\s*\d+|Skills?\s*Time|[A-D])$/i);
    if (m) {
      unit = `CH${m[1]}`;
      rest = m[2].trim();
    } else {
      m = s.match(/^Chapter\s*(\d+)\s*[-\s_]*(.*)$/i);
      if (!m) return null;
      unit = `CH${m[1]}`;
      rest = m[2].trim();
    }
  }

  let title: string;
  if (!rest) title = "Practice";
  else if (rest.length === 1) title = `Practice ${rest.toUpperCase()}`;
  else if (/^skills/i.test(rest)) title = "Skills Time";
  else title = rest.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

  return { unit, title, rest: slug(rest) || "x" };
}

export function buildId(book: string, unit: string, rest: string): string {
  return slug(`${book} ${unit} ${rest}`);
}

export type FileRole = "audio" | "answer" | "source";

/**
 * 名字里常常写着 practice / listening / 答案 / 原文 这些区分词，
 * 去掉之后三类文件才能按同一个键配对。
 */
export function normKey(text: string, role: FileRole = "audio"): string {
  let t = text.toLowerCase();
  if (role === "answer") {
    t = t.replace(/\b(?:answers?|keys?)\b/g, " ").replace(/答案/g, " ");
  }
  if (role === "source") {
    t = t
      .replace(/\b(?:transcripts?|tape\s*scripts?|scripts?)\b/g, " ")
      .replace(/听力原文|原文/g, " ");
  }
  t = t.replace(/listening/g, "").replace(/practice/g, "").replace(/chapter/g, "ch");
  t = t.replace(/^\s*\d+[ab][-\s_]*/, ""); // 去掉年级前缀：5a- / 5b-
  return t.replace(/[^a-z0-9]/g, "");
}

export function extOf(name: string): string {
  const m = name.match(/\.[A-Za-z0-9]+$/);
  return m ? m[0].toLowerCase() : "";
}

export function baseName(name: string): string {
  return name.replace(/\.[^./\\]+$/, "");
}

/**
 * 按规范化后的名字配对。同一类里有重名时优先取名字完全规范一致的，
 * 否则取排序后的第一个（和 batch.py 的行为一致）。
 */
export function indexByKey<T extends { file: File; name: string }>(
  items: T[],
  role: FileRole,
): Map<string, T> {
  const map = new Map<string, T>();
  for (const item of [...items].sort((a, b) => a.name.localeCompare(b.name, "en"))) {
    const key = normKey(baseName(item.name), role);
    if (!map.has(key)) map.set(key, item);
  }
  return map;
}
