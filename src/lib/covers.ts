import type { Question } from "../types";

/**
 * Some exercises do not give one answer pause per printed question: the page
 * says "You now have 15 seconds to answer Questions 1 and 2." and pauses once
 * for both. The data keeps one question per pause, so the page has to show the
 * printed numbers, or the teacher and the class are looking at two different
 * counts.
 */

function span(q: Question): string | null {
  const covers = q.covers;
  if (!covers || covers.length === 0) return null;
  return covers.length === 1 ? `${covers[0]}` : `${covers[0]}–${covers[covers.length - 1]}`;
}

/** "第 1–3 题" when the pause covers several printed questions, else "第 N 题". */
export function questionLabel(q: Question): string {
  const s = span(q);
  return s ? `第 ${s} 题` : `第 ${q.no} 题`;
}

/** What a question-grid button shows: the printed numbers, or the plain number. */
export function gridLabel(q: Question): string {
  return span(q) ?? String(q.no);
}

/** The whole exercise is one passage with a single answer pause. */
export function isWholePassage(questions: Question[]): boolean {
  return questions.length === 1 && (questions[0].covers?.length ?? 0) > 1;
}

/** How many printed questions the exercise has, when it says so. */
export function printedTotal(questions: Question[]): number | null {
  let max = 0;
  for (const q of questions) {
    for (const n of q.covers ?? []) max = Math.max(max, n);
  }
  return max > 0 ? max : null;
}
