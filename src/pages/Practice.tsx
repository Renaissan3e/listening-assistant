import { useCallback, useEffect, useState } from "react";
import type { AudioState } from "../lib/useCachedAudio";
import { audioUrl, formatTime } from "../lib/api";
import { useCachedAudio } from "../lib/useCachedAudio";
import { useContent } from "../lib/useContent";
import { usePlayer } from "../lib/usePlayer";
import { useNextItem } from "../lib/nextItem";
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

export function PracticePage({ id, onNavigate }: Props) {
  const { content, error, reload } = useContent(id);
  const audio = useCachedAudio(content ? audioUrl(content.audio) : null);
  const player = usePlayer(audio.url);
  const { time, playing, error: playError, fatal, toggle, play, pause, seek } = player;
  const nextItem = useNextItem(id);
  // 题号位置默认不显示：屏幕投出来时，孩子一眼看到每道题在哪会降低练习难度。
  // 老师需要时当场打开，换一条练习重新回到关闭。
  const [showMarks, setShowMarks] = useState(false);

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
        <div className="card notice error">
          {error}
          <div>
            <button className="btn" onClick={reload}>
              重新读取
            </button>
          </div>
        </div>
      </div>
    );
  }
  if (!content) {
    return (
      <div className="frame frame--app">
        <header className="frame__head">
          <div className="head-title">
            <div className="skeleton" style={{ width: "180px", height: "12px" }} />
            <div className="skeleton" style={{ width: "260px", height: "26px", marginTop: "8px" }} />
          </div>
        </header>
        <div className="frame__body">
          <div className="skeleton" style={{ height: "200px" }} />
        </div>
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
      ? `音频还在下载 ${Math.round(audio.progress * 100)}%`
      : audio.problem ?? "音频不可用";

  // 题号键只定位、不播放：老师想「先看题再放」是常态，要出声再点大圆键。
  const locate = (from: number) => {
    pause();
    seek(from);
  };

  return (
    <div className="frame frame--app">
      <header className="frame__head">
        <div>
          <div className="kicker">
            {content.book} · {content.unit}
          </div>
          <h1>{content.title}</h1>
          {content.subtitle && <p>{content.subtitle}</p>}
        </div>
        <div className="head-pills">
          <span className="pill">{content.questions.length} 题</span>
          <span className="pill">{formatTime(content.duration)}</span>
          <CacheBadge audio={audio} fatal={fatal} />
          {showMarks && current > 0 && <span className="pill on">正在第 {current} 题</span>}
        </div>
      </header>

      <div className="frame__body">
        {notice && <div className={`card notice ${notice.tone}`}>{notice.text}</div>}

        <div className="practice-grid">
          <section className="card player-card">
            <button
              className="play-big"
              onClick={() => toggle(0)}
              disabled={blocked}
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
                ticks={showMarks ? ticks : []}
                tickLabels={showMarks ? tickLabels : []}
                onSeek={(t) => seek(t)}
                step={10}
                label="整段进度"
              />
              <div className="time-row">
                <span>{formatTime(time)}</span>
                <span>{formatTime(duration)}</span>
              </div>
              <div className="player-foot">
                <p className="hint">
                  整段播放，含题干和 8 秒答题留白。
                  {showMarks && " 竖线是每道题的起点，线上数字是题号。"}
                </p>
                <button
                  type="button"
                  className="btn ghost player-marks"
                  onClick={() => setShowMarks((on) => !on)}
                >
                  {showMarks ? "隐藏题号位置" : "显示题号位置"}
                </button>
              </div>
            </div>
          </section>

          <section className="card qstrip" role="group" aria-label="从某一道题开始">
            <div className="label">从第几题开始</div>
            <div className="qstrip__row">
              {content.questions.map((q) => (
                <button
                  key={q.no}
                  className={`qkey${showMarks && q.no === current ? " active" : ""}`}
                  onClick={() => locate(q.from)}
                  disabled={blocked}
                  aria-label={`定位到第 ${q.no} 题`}
                >
                  {q.no}
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>

      <div className="actionbar">
        <div className="actionbar__actions">
          <button className="btn" onClick={() => play(0)} disabled={blocked}>
            从头播放
          </button>
          <button className="btn primary" onClick={() => onNavigate(`#/p/${id}/answers`)}>
            核对答案
          </button>
        </div>

        {nextItem && (
          <div className="actionbar__next">
            <button
              className="btn ghost"
              onClick={() => onNavigate(`#/p/${nextItem.id}`)}
              title={`下一条：${nextItem.book} · ${nextItem.unit} · ${nextItem.title}`}
            >
              下一条 · {nextItem.title} <Icon name="next" size={18} />
            </button>
          </div>
        )}

        {blocked && (
          <div className={fatal ? "actionbar__note bad" : "actionbar__note"}>
            不能播放：{blockedWhy}
          </div>
        )}
      </div>
    </div>
  );
}
