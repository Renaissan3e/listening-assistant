import type { Summary } from "../types";
import { formatTime } from "../lib/api";
import { Icon } from "../components/Icon";

type Props = {
  items: Summary[];
  today: string[];
  onNavigate: (hash: string) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
};

export function TodayPage({ items, today, onNavigate, onRemove, onClear }: Props) {
  const picked = today
    .map((id) => items.find((item) => item.id === id))
    .filter((item): item is Summary => Boolean(item));

  return (
    <div className="wrap">
      <header className="page-head row-head">
        <div>
          <h1>备课室</h1>
          <p>
            {picked.length
              ? `共 ${picked.length} 条，按顺序上课。`
              : "把今天要讲的练习排好队，一键开始。"}
          </p>
        </div>
        {picked.length > 0 && (
          <button className="btn ghost" onClick={onClear}>
            清空
          </button>
        )}
      </header>

      {picked.length === 0 && (
        <div className="card notice">
          去 <button className="link" onClick={() => onNavigate("#/")}>素材库</button> 点卡片右上角的
          ＋，把今天要讲的加进来。
        </div>
      )}

      <div className="today-list">
        {picked.map((item, i) => (
          <div className="card today-row" key={item.id}>
            <span className="order">{i + 1}</span>
            <div className="today-main">
              <div className="kicker">
                {item.book} · {item.unit}
              </div>
              <div className="today-title">{item.title}</div>
              <div className="card-meta">
                <span>{item.questionCount} 段</span>
                <span>·</span>
                <span>{formatTime(item.duration)}</span>
              </div>
            </div>
            <div className="today-actions">
              <button className="btn primary" onClick={() => onNavigate(`#/p/${item.id}`)}>
                练习
              </button>
              <button className="btn" onClick={() => onNavigate(`#/p/${item.id}/q/1`)}>
                讲评
              </button>
              <button className="btn ghost icon" title="移出清单" onClick={() => onRemove(item.id)}>
                <Icon name="close" size={16} />
              </button>
            </div>
          </div>
        ))}
      </div>

      {picked.length > 0 && (
        <button className="btn primary wide" onClick={() => onNavigate(`#/p/${picked[0].id}`)}>
          开始上课 · {picked[0].title}
        </button>
      )}
    </div>
  );
}
