import { useCallback, useRef, type KeyboardEvent, type PointerEvent } from "react";

type Props = {
  value: number;
  max: number;
  ticks?: number[];
  /** One label per tick, drawn above the bar (question numbers). */
  tickLabels?: string[];
  onSeek?: (value: number) => void;
  /** Keyboard step in seconds; defaults to 5. */
  step?: number;
  className?: string;
  label?: string;
};

export function Progress({
  value,
  max,
  ticks = [],
  tickLabels = [],
  onSeek,
  step = 5,
  className = "",
  label,
}: Props) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;

  const seekAt = useCallback(
    (clientX: number) => {
      const track = trackRef.current;
      if (!onSeek || !track || max <= 0) return;
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      onSeek(ratio * max);
    },
    [max, onSeek],
  );

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (!onSeek) return;
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    seekAt(e.clientX);
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    seekAt(e.clientX);
  }

  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (!onSeek || max <= 0) return;
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") {
      return;
    }
    // Own the arrow keys while the bar has focus; the page-level shortcuts
    // (previous / next question) must not fire underneath.
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Home") onSeek(0);
    else if (e.key === "End") onSeek(max);
    else onSeek(Math.min(max, Math.max(0, value + (e.key === "ArrowRight" ? step : -step))));
  }

  const seekable = !!onSeek && max > 0;

  return (
    <div className={`progress-hit${seekable ? " seekable" : ""} ${className}`}>
      <div
        className={`progress${seekable ? " seekable" : ""}`}
        ref={trackRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
        role={seekable ? "slider" : undefined}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={Math.round(max)}
        aria-valuenow={Math.round(value)}
        tabIndex={seekable ? 0 : undefined}
      >
        <div className="fill" style={{ width: `${pct}%` }} />
        <div className="knob" style={{ left: `${pct}%` }} />
        {ticks.map((t, i) => (
          <span
            key={i}
            className="tick"
            style={{ left: `${max > 0 ? Math.min(100, Math.max(0, (t / max) * 100)) : 0}%` }}
          >
            {tickLabels[i] != null && <span className="tick-label">{tickLabels[i]}</span>}
          </span>
        ))}
      </div>
    </div>
  );
}
