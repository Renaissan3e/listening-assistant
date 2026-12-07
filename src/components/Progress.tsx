import type { PointerEvent } from "react";

type Props = {
  value: number;
  max: number;
  ticks?: number[];
  onSeek?: (value: number) => void;
  className?: string;
};

export function Progress({ value, max, ticks = [], onSeek, className = "" }: Props) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;

  function handle(e: PointerEvent<HTMLDivElement>) {
    if (!onSeek || max <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    onSeek(ratio * max);
  }

  return (
    <div
      className={`progress${onSeek ? " seekable" : ""} ${className}`}
      onPointerDown={handle}
      role={onSeek ? "slider" : undefined}
      aria-valuemin={0}
      aria-valuemax={Math.round(max)}
      aria-valuenow={Math.round(value)}
      tabIndex={onSeek ? 0 : undefined}
    >
      <div className="fill" style={{ width: `${pct}%` }} />
      {ticks.map((t, i) => (
        <span key={i} className="tick" style={{ left: `${max > 0 ? (t / max) * 100 : 0}%` }} />
      ))}
    </div>
  );
}
