import type { Summary } from "../types";
import { formatTime } from "../lib/api";

type Props = {
  items: Summary[] | null;
  error: string | null;
  today: string[];
  onNavigate: (hash: string) => void;
  onAddToToday: (id: string) => void;
};

export function LibraryPage({ items, error, today, onNavigate, onAddToToday }: Props) {
  return (
    <div className="wrap">
      <header className="page-head">
        <h1>听力库</h1>
        <p>整段练习，逐题讲评。上课前把今天要讲的加入今日清单。</p>
      </header>

      {error && <div className="card notice error">{error}</div>}
      {!items && !error && <div className="card notice">正在读取内容…</div>}

      <div className="grid-cards">
        {items?.map((item) => {
          const inToday = today.includes(item.id);
          return (
            <article className="card practice-card" key={item.id}>
              <div className="kicker">
                {item.book} · {item.unit}
              </div>
              <h2>{item.title}</h2>
              <p className="desc">{item.subtitle}</p>
              <div className="card-meta">
                <span>{item.questionCount} 道题</span>
                <span>·</span>
                <span>{formatTime(item.duration)}</span>
              </div>
              <div className="card-actions">
                <button className="btn primary" onClick={() => onNavigate(`#/p/${item.id}`)}>
                  播放
                </button>
                <button className="btn" onClick={() => onNavigate(`#/p/${item.id}/q/1`)}>
                  讲评
                </button>
                <button
                  className={`btn${inToday ? " on" : ""}`}
                  onClick={() => onAddToToday(item.id)}
                  disabled={inToday}
                >
                  {inToday ? "已在清单" : "＋ 今日"}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
