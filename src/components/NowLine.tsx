import { Fragment } from "react";
import type { Line } from "../types";
import { activeLineIndex, firstLineIndex, lineEnd, lineStart } from "../lib/lines";

type Props = {
  lines: Line[];
  time: number;
  onSeek?: (t: number) => void;
  onPlayLine?: (from: number, to: number) => void;
};

const BEFORE = 6;
const AFTER = 10;

/**
 * The "where are we now" strip. One OCR line can be a whole poem stanza, so
 * this shows a window of words around the playhead instead of the full line:
 * big enough to read from the back row, short enough to stay on one screen.
 * The printed screenshot stays the authoritative text; this is only a pointer,
 * and its wording can carry OCR slips.
 */
export function NowLine({ lines, time, onSeek, onPlayLine }: Props) {
  const active = activeLineIndex(lines, time);
  const index = active >= 0 ? active : firstLineIndex(lines);
  if (index < 0) return null;

  const line = lines[index];
  const from = lineStart(line);
  const to = lineEnd(line);
  const pending = active < 0;
  const canPlay = !!onPlayLine && from != null && to != null && to > from;

  let current = -1;
  if (!pending) {
    for (let i = 0; i < line.words.length; i++) {
      const w = line.words[i];
      if (w.s != null && w.e != null && time >= w.s && time < w.e) {
        current = i;
        break;
      }
    }
    if (current < 0) {
      for (let i = 0; i < line.words.length; i++) {
        const s = line.words[i].s;
        if (s != null && time >= s) current = i;
      }
    }
  }

  const centre = current >= 0 ? current : 0;
  const from0 = Math.max(0, centre - BEFORE);
  const to0 = Math.min(line.words.length, centre + AFTER + 1);
  const shown = line.words.slice(from0, to0);

  return (
    <div className={`now-line${pending ? " pending" : ""}`}>
      <div className="now-head">
        <span className="now-tag">{pending ? "接下来" : "正在播"}</span>
        <span className="now-who">{line.who}</span>
        <span className="now-count">
          第 {index + 1} 句 / 共 {lines.length} 句
        </span>
        {canPlay && (
          <button type="button" className="btn small" onClick={() => onPlayLine!(from!, to!)}>
            重听这句
          </button>
        )}
      </div>
      <p className="now-text">
        {from0 > 0 && <span className="now-gap">… </span>}
        {shown.map((word, i) => {
          const at = from0 + i;
          const isNow = at === current;
          const done = word.s != null && word.e != null && time >= word.e;
          const cls = `word${word.blank ? " blank" : ""}${done ? " done" : ""}${
            isNow ? " now" : ""
          }`;
          const body =
            onSeek && word.s != null ? (
              <button
                type="button"
                className={cls}
                title="跳到这个词"
                onClick={() => onSeek!(word.s!)}
              >
                {word.w}
              </button>
            ) : (
              <span className={cls}>{word.w}</span>
            );
          return (
            <Fragment key={at}>
              {body}
              {" "}
            </Fragment>
          );
        })}
        {to0 < line.words.length && <span className="now-gap"> …</span>}
      </p>
    </div>
  );
}
