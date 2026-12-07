import type { AudioState } from "../lib/useCachedAudio";
import { audioUrl, formatTime } from "../lib/api";
import { useCachedAudio } from "../lib/useCachedAudio";
import { useContent } from "../lib/useContent";
import { usePlayer } from "../lib/usePlayer";
import { Progress } from "../components/Progress";
import { Icon } from "../components/Icon";

type Props = {
  id: string;
  onNavigate: (hash: string) => void;
};

export function CacheBadge({ audio }: { audio: AudioState }) {
  if (audio.status === "loading") {
    return <span className="pill wait">缓存中 {Math.round(audio.progress * 100)}%</span>;
  }
  if (audio.status === "cached") return <span className="pill ok">已缓存 · 断网可用</span>;
  if (audio.status === "stored") return <span className="pill ok">已下载到本机</span>;
  if (audio.status === "online") return <span className="pill">在线播放</span>;
  if (audio.status === "error") return <span className="pill bad">音频不可用</span>;
  return null;
}

export function PracticePage({ id, onNavigate }: Props) {
  const { content, error } = useContent(id);
  const audio = useCachedAudio(content ? audioUrl(content.audio) : null);
  const player = usePlayer(audio.url);

  if (error) {
    return (
      <div className="wrap">
        <div className="card notice error">{error}</div>
      </div>
    );
  }
  if (!content) {
    return (
      <div className="wrap">
        <div className="card notice">正在读取内容…</div>
      </div>
    );
  }

  const duration = player.duration || content.duration;
  const ticks = content.questions.map((q) => q.from);

  return (
    <div className="wrap">
      <div className="kicker">
        {content.book} · {content.unit}
      </div>
      <h1 className="title">{content.title}</h1>
      <p className="sub">{content.subtitle}</p>

      <div className="stats">
        <span className="pill">{content.questions.length} 道题</span>
        <span className="pill">{formatTime(content.duration)}</span>
        <CacheBadge audio={audio} />
      </div>

      <section className="card player-card">
        <button
          className="play-big"
          onClick={() => player.toggle(0)}
          aria-label={player.playing ? "暂停" : "播放"}
        >
          <span className="glyph">
            <Icon name={player.playing ? "pause" : "play"} size={34} />
          </span>
        </button>

        <div className="player-body">
          <Progress
            value={player.time}
            max={duration}
            ticks={ticks}
            onSeek={(t) => player.seek(t)}
          />
          <div className="time-row">
            <span>{formatTime(player.time)}</span>
            <span>{formatTime(duration)}</span>
          </div>
          <p className="hint">
            整段播放，含题干和 8 秒答题留白。竖线是每道题的起点。
          </p>
        </div>
      </section>

      <div className="practice-actions">
        <button className="btn primary wide" onClick={() => onNavigate(`#/p/${id}/q/1`)}>
          进入讲评模式
        </button>
        <button className="btn" onClick={() => player.play(0)}>
          从头播放
        </button>
      </div>
    </div>
  );
}
