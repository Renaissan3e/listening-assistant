import { Fragment, useEffect, useRef } from "react";
import type { Line } from "../types";
import { activeLineIndex, lineEnd, lineStart } from "../lib/lines";

type Props = {
  lines: Line[];
  time: number;
  /** Jump the playhead to a word (or to a line's first word). */
  onSeek?: (t: number) => void;
  /** Play one whole line from its first word to its last. */
  onPlayLine?: (from: number, to: number) => void;
};

/** Full text transcript used when a question has no screenshot crop. */
export function Transcript({ lines, time, onSeek, onPlayLine }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<(HTMLParagraphElement | null)[]>([]);

  const activeLine = activeLineIndex(lines, time);

  useEffect(() => {
    if (activeLine < 0) return;
    const box = containerRef.current;
    const el = lineRefs.current[activeLine];
    if (!box || !el) return;
    const top = el.offsetTop - box.clientHeight / 2 + el.clientHeight / 2;
    box.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }, [activeLine]);

  const clickable = !!onSeek;

  return (
    <div className="transcript" ref={containerRef}>
      {lines.map((line, i) => {
        const from = lineStart(line);
        const to = lineEnd(line);
        const canPlayLine = !!onPlayLine && from != null && to != null && to > from;
        return (
          <p
            key={i}
            ref={(el) => {
              lineRefs.current[i] = el;
            }}
            className={`line ${line.kind} ${line.shared ? "shared" : ""} ${
              i === activeLine ? " active" : ""
            }`}
          >
            {canPlayLine && (
              <button
                type="button"
                className="line-play"
                title="从这一句开头再听一遍"
                aria-label="从这一句开头再听一遍"
                onClick={() => onPlayLine!(from!, to!)}
              >
                ▶
              </button>
            )}
            <span className="who">{line.who}</span>
            <span className="words">
              {line.words.map((word, j) => {
                const done = word.s != null && word.e != null && time >= word.e;
                const now =
                  word.s != null && word.e != null && time >= word.s && time < word.e;
                const cls = `word${word.blank ? " blank" : ""}${done ? " done" : ""}${
                  now ? " now" : ""
                }`;
                const body =
                  clickable && word.s != null ? (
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
                  <Fragment key={j}>
                    {body}{" "}
                  </Fragment>
                );
              })}
            </span>
          </p>
        );
      })}
    </div>
  );
}
