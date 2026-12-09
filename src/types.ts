export type Who = "announcer" | "narrator";

export type Word = { w: string; s?: number; e?: number; blank?: boolean };

export type Line = {
  who: string;
  kind: "speech" | "question" | "passage";
  words: Word[];
  shared?: boolean;
};

export type Passage = {
  from: number;
  to: number;
  standalone: boolean;
  has: boolean;
};

export type Shot = {
  image: string;
  top: number;
  bottom: number;
  width: number;
  height: number;
};

export type Question = {
  no: number;
  from: number;
  to: number;
  beep: number;
  passage?: Passage;
  stem?: string;
  options?: string[];
  /** Printed question numbers this answer pause covers, when it is more than one. */
  covers?: number[];
  transcript?: Shot;
  lines: Line[];
};

export type Sheet = {
  image: string;
  width: number;
  height: number;
};

export type Content = {
  id: string;
  book: string;
  unit: string;
  title: string;
  subtitle: string;
  audio: string;
  duration: number;
  sheet?: Sheet;
  intro?: { who: Who; text: string };
  outro?: { who: Who; text: string; from: number; to: number };
  repeat?: { from: number; to: number };
  questions: Question[];
};

export type Summary = {
  id: string;
  book: string;
  unit: string;
  title: string;
  subtitle: string;
  questionCount: number;
  duration: number;
  audio: string;
  /** 这台设备自己导入的，不在线上仓库里。 */
  local?: boolean;
  /** 本机导入时的提醒（分段对不上、用了整页原文等），素材库据此显示「待核对」。 */
  localNote?: string;
  /** 第一题起点（秒），本机导入后可以再改。 */
  firstFrom?: number;
  /** 第一题答题留白的起点（秒），波形上标一下「到这里就该停了」。 */
  firstBeep?: number;
  /** 本机导入的响度轮廓，供选择第 1 题起点时画波形。 */
  envelope?: number[];
};
