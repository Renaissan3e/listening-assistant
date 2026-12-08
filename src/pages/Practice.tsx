import { useCallback, useEffect } from "react";
import type { AudioState } from "../lib/useCachedAudio";
import { audioUrl, formatTime } from "../lib/api";
import { useCachedAudio } from "../lib/useCachedAudio";
import { useContent } from "../lib/useContent";
import { usePlayer } from "../lib/usePlayer";
import { audioNotice } from "../lib/audioNotice";
import { Progress } from "../components/Progress";
import { Icon } from "../components/Icon";

type Props = {
  id: string;
  onNavigate: (hash: string) => void;
};

export function CacheBadge({
  audio,
  fatal = false,
}: {
  audio: AudioState;
  /** The audio element itself failed: whatever the cache says, it will not play. */
  fatal?: boolean;
}) {
  if (fatal) {
    return <span className="pill bad">音频不可用</span>;
  }
  if (audio.status === "loading") {
    return <span className="pill wait">缓存中 {Math.round(audio.progress * 100)}%</span>;
  }
  if (audio.status === "cached") return <span className="pill ok">已缓存 · 断网可用</span>;
  if (audio.status === "stored") return <span className="pill ok">已存到本机 · 断网可用</span>;
  if (audio.status === "session") {
    return (
      <span className="pill warn" title={audio.problem ?? undefined}>
        未缓存（本次会话可用）
      </span>
    );
  }
  if (audio.status === "online") {
    return (
      <span className="pill warn" title={audio.problem ?? undefined}>
        在线播放 · 未缓存
      </span>
    );
  }
  if (audio.status === "error") {
    return (
      <span className="pill bad" title={audio.problem ?? undefined}>
        音频不可用
      </span>
    );
  }
  return null;
}

export type Notice = { tone: "wait" | "warn" | "error"; text: string } | null;

export function PracticePage({ id, onNavigate }: Props) {
  const { content, error } = useContent(id);
  const audio = useCachedAudio(content ? audioUrl(content.audio) : null);
  const player = usePlayer(audio.url);
  const { time, playing, error: playError, fatal, toggle, play, seek } = player;

  const duration = player.duration || content?.duration || 0;
  const downloading = audio.status === "loading";

  const handleKey = useCallback(
    (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (e.code !== "Space") return;
      e.preventDefault();
      if (audio.url && !downloading) toggle(0);
    },
    [audio.url, downloading, toggle],
  );

  useEffect(() => {
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [handleKey]);

  if (error) {
    return (
      <div className="frame frame--app">
        <div className="card notice error">{error}</div>
      </div>
    );
  }
  if (!content) {
    return (
      <div className="frame frame--app">
        <div className="card notice">正在读取内容…</div>
      </div>
    );
  }

  const ticks = content.questions.map((q) => q.from);
  const tickLabels = content.questions.map((q) => String(q.no));

  const notice = audioNotice(audio, playError);

  const current = content.questions.reduce(
    (found, q) => (time >= q.from ? q.no : found),
    0,
  );

  const blocked = !audio.url || downloading || fatal;
  const blockedWhy = fatal
    ? playError ?? "音频不可用"
    : downloading
      ? "音频还在下载"
      : audio.problem ?? "音频不可用";

  return (
    <div className="frame frame--app practice-wrap">
      <header className="frame__head">
        <div>
          <div className="kicker">
            {content.book} · {content.unit}
          </div>
          <h1>{content.title}</h1>
          {content.subtitle && <p>{content.subtitle}</p>}
        </div>
      </header>

      <div className="frame__body">
        <div className="stats">
          <span className="pill">{content.questions.length} 题</span>
          <span className="pill">{formatTime(content.duration)}</span>
          <CacheBadge audio={audio} fatal={fatal} />
        </div>

        {notice && <div className={`card notice ${notice.tone}`}>{notice.text}</div>}

        <section className="card player-card">
          <button
            className="play-big"
            onClick={() => toggle(0)}
            disabled={blocked}
            title={blocked ? blockedWhy : undefined}
            aria-label={playing ? "暂停" : blocked ? `不能播放：${blockedWhy}` : "播放"}
          >
            <span className="glyph">
              <Icon name={playing ? "pause" : "play"} size={34} />
            </span>
          </button>

          <div className="player-body">
            <Progress
              value={time}
              max={duration}
              ticks={ticks}
              tickLabels={tickLabels}
              onSeek={(t) => seek(t)}
              step={10}
              label="整段进度"
            />
            <div className="time-row">
              <span>{formatTime(time)}</span>
              <span>{formatTime(duration)}</span>
            </div>
            <p className="hint">
              整段播放，含题干和 8 秒答题留白。竖线是每道题的起点，线上数字是题号。
              {current > 0 && ` 现在在第 ${current} 题。`}
            </p>
          </div>
        </section>

        <div className="qstrip" role="group" aria-label="从某一道题开始播">
          <span className="aside-label">从第几题开始</span>
          <div className="qstrip-row">
            {content.questions.map((q) => (
              <button
                key={q.no}
                className={`qbtn${q.no === current ? " active" : ""}`}
                onClick={() => play(q.from)}
                disabled={blocked}
                title={blocked ? blockedWhy : `从第 ${q.no} 题开始播`}
                aria-label={`从第 ${q.no} 题开始播`}
              >
                {q.no}
              </button>
            ))}
          </div>
        </div>

        <div className="practice-actions">
          <button className="btn primary wide" onClick={() => onNavigate(`#/p/${id}/answers`)}>
            核对答案
          </button>
          <button className="btn" onClick={() => play(0)} disabled={blocked} title={blocked ? blockedWhy : undefined}>
            从头播放
          </button>
        </div>

        <p className="hint">点大圆键开始 / 暂停。讲评模式播到提示音就停，不会等 8 秒留白。</p>
      </div>
    </div>
  );
}
