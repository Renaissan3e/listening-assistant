import { useEffect, useRef } from "react";
import type { Line } from "../types";

export function Transcript({ lines, time }: { lines: Line[]; time: number }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<(HTMLParagraphElement | null)[]>([]);

  const activeLine = lines.findIndex((line) =>
    line.words.some((w) => w.s != null && w.e != null && time >= w.s && time < w.e),
  );

  useEffect(() => {
    if (activeLine < 0) return;
    const box = containerRef.current;
    const el = lineRefs.current[activeLine];
    if (!box || !el) return;
    const top = el.offsetTop - box.clientHeight / 2 + el.clientHeight / 2;
    box.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }, [activeLine]);

  return (
    <div className="transcript" ref={containerRef}>
      {lines.map((line, i) => (
        <p
          key={i}
          ref={(el) => {
            lineRefs.current[i] = el;
          }}
          className={`line ${line.kind} ${line.shared ? "shared" : ""} ${i === activeLine ? "active" : ""}`}
        >
          <span className="who">{line.who === "announcer" ? "Announcer" : "Narrator"}</span>
          <span className="words">
            {line.words.map((word, j) => {
              const done = word.s != null && word.e != null && time >= word.e;
              const now = word.s != null && word.e != null && time >= word.s && time < word.e;
              return (
                <span key={j}>
                  <span
                    className={`word${word.blank ? " blank" : ""}${done ? " done" : ""}${now ? " now" : ""}`}
                  >
                    {word.w}
                  </span>{" "}
                </span>
              );
            })}
          </span>
        </p>
      ))}
    </div>
  );
}
