/**
 * 一条练习的浏览器端生成：音频切点 + 原文裁切框 + 答案页，拼成 content JSON。
 *
 * 不再做强制对齐，所以：
 *  - 不产生词级时间戳，`lines` 是空的（讲评页对空数组是安全的）
 *  - 第一题从哪开始只能猜（见 audio.ts 的 guessFirstStart），界面上可改
 *  - 原文分段靠印刷的答题停顿标记；数量对不上就整页原文，不硬切
 */
import type { Content, Question, Shot } from "../../types";
import type { LocalFiles } from "../localStore";
import { analyseFile, type AudioAnalysis } from "./audio";
import { imageSize, recognizePage } from "./ocr";
import {
  WHOLE_EXERCISE,
  buildSegments,
  coversFromText,
  cropFor,
  findMarkers,
  passageRegion,
  resolveOverlaps,
} from "./segments";
import { extOf } from "./names";

export type BuildMeta = {
  id: string;
  book: string;
  unit: string;
  title: string;
  subtitle: string;
};

export type BuildResult = {
  content: Content;
  files: LocalFiles;
  warnings: string[];
  /** 原文页上认出的标记数 / 音频里的答题留白数，界面上显示「对上了没有」。 */
  markers: number;
  pauses: number;
  /** 第一题起点是猜的，界面可以改成老师听过的时间。 */
  firstStart: number;
  analysis: AudioAnalysis;
};

export async function buildContent(
  meta: BuildMeta,
  audio: File,
  source: File,
  answer: File | null,
  onStep?: (label: string) => void,
): Promise<BuildResult> {
  onStep?.("分析音频…");
  const analysis = await analyseFile(audio);

  onStep?.("识别原文截图…");
  const page = await recognizePage(source);
  const markers = findMarkers(page.rows);
  const { segments } = buildSegments(page.rows, markers);

  const count = analysis.cuts.length;
  const warnings: string[] = [];
  const sourcePath = `source/${meta.id}${extOf(source.name) || ".jpg"}`;
  // 不做对齐，第 1 题的真实起点只能听；先给 0（宁可把前奏带上，也不切掉正文），
  // 导入后可以在本机素材列表里改成老师听到的秒数。
  const firstStart = 0;

  const coversList: (number[] | null)[] = [];
  let shots: Shot[];

  if (segments.length === count) {
    const crops = resolveOverlaps(
      segments,
      segments.map((segment) => cropFor(segment, page.height)),
    );
    shots = crops.map((crop) => ({
      image: sourcePath,
      ...crop,
      width: page.width,
      height: page.height,
    }));
    for (const segment of segments) {
      coversList.push(coversFromText(segment.map((row) => row.text).join(" ")));
    }
    // 整篇只留白一次、印刷页不印题号的练习，题号只能人工给；
    // 这类练习的原文页上也只有一个标记，会走上面这一支，别忘了补题号。
    if (count === 1) {
      const whole = WHOLE_EXERCISE[meta.id];
      if (whole) coversList[0] = [...whole];
    }
  } else {
    warnings.push(
      `原文页上认出 ${markers.length} 个答题停顿，音频里是 ${count} 个，分段对不上。` +
        "这条先用整页原文（讲评时不分段），需要逐题裁切的话请人工处理。",
    );
    const region = passageRegion(page.rows, markers);
    shots = Array.from({ length: count }, () => ({
      image: sourcePath,
      top: region.top,
      bottom: region.bottom,
      width: page.width,
      height: page.height,
    }));
    // 只有「整篇一次留白」这一种练习，题号能人工确定
    const whole = count === 1 ? WHOLE_EXERCISE[meta.id] : undefined;
    for (let i = 0; i < count; i++) coversList.push(whole ? [...whole] : null);
  }

  const questions: Question[] = analysis.cuts.map((cut, i) => {
    const question: Question = {
      no: cut.no,
      from: i === 0 ? firstStart : cut.from,
      to: cut.to,
      beep: cut.beep,
      transcript: shots[i],
      lines: [],
    };
    const covers = coversList[i];
    if (covers) question.covers = covers;
    return question;
  });

  let sheet: Content["sheet"];
  if (answer) {
    const size = await imageSize(answer);
    sheet = {
      image: `sheet/${meta.id}${extOf(answer.name) || ".jpg"}`,
      width: size.width,
      height: size.height,
    };
  }

  const content: Content = {
    id: meta.id,
    book: meta.book,
    unit: meta.unit,
    title: meta.title,
    subtitle: meta.subtitle,
    audio: `audio/${meta.id}${extOf(audio.name) || ".mp3"}`,
    duration: analysis.duration,
    sheet,
    questions,
  };

  return {
    content,
    files: { audio, source, sheet: answer ?? undefined },
    warnings,
    markers: markers.length,
    pauses: count,
    firstStart,
    analysis,
  };
}
