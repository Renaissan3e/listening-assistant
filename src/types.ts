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
};
