import { useMemo } from "react";
import type { Summary } from "../types";
import { formatTime } from "../lib/api";
import { Icon } from "../components/Icon";

type Props = {
  items: Summary[] | null;
  error: string | null;
  today: string[];
  onNavigate: (hash: string) => void;
  onAddToToday: (id: string) => void;
  onReload: () => void;
};

export function LibraryPage({ items, error, today, onNavigate, onAddToToday, onReload }: Props) {
  const books = useMemo(() => {
    const map = new Map<string, Map<string, Summary[]>>();
    for (const item of items ?? []) {
      if (!map.has(item.book)) map.set(item.book, new Map());
      const units = map.get(item.book)!;
      if (!units.has(item.unit)) units.set(item.unit, []);
      units.get(item.unit)!.push(item);
    }
    return [...map.entries()].map(
      ([book, units]) => [book, [...units.entries()]] as const,
    );
  }, [items]);

  return (
    <div className="frame frame--page">
      <header className="frame__head">
        <div>
          <h1>素材库</h1>
          <p>
            按教材和章节分层。挑好练习去「备课室」排今天的顺序。
            {items ? ` 共 ${items.length} 条。` : ""}
          </p>
        </div>
      </header>

      {error && (
        <div className="card notice error">
          {error}
          <div>
            <button className="btn" onClick={onReload}>
              重新读取
            </button>
          </div>
        </div>
      )}
      {!items && !error && <div className="card notice">正在读取内容…</div>}

      {books.map(([book, units]) => (
        <section className="book" key={book}>
          <h2 className="book-title">{book}</h2>
          {units.map(([unit, list]) => (
            <div className="unit" key={unit}>
              <div className="unit-title">{unit}</div>
              <div className="grid-cards">
                {list.map((item) => {
                  const inPlanned = today.includes(item.id);
                  return (
                    <article className="card practice-card" key={item.id}>
                      <button
                        className={`card-add${inPlanned ? " on" : ""}`}
                        onClick={() => onAddToToday(item.id)}
                        disabled={inPlanned}
                        aria-label={inPlanned ? "已在备课室" : "加入备课室"}
                      >
                        <span className="tip">{inPlanned ? "已在备课室" : "加入备课室"}</span>
                        <Icon name={inPlanned ? "check" : "plus"} size={14} />
                      </button>
                      <h3>{item.title}</h3>
                      <div className="pc-row">
                        <span className="card-meta">
                          {item.questionCount} 题 · {formatTime(item.duration)}
                        </span>
                        <div className="card-actions">
                          <button className="btn primary" onClick={() => onNavigate(`#/p/${item.id}`)}>
                            播放
                          </button>
                          <button className="btn" onClick={() => onNavigate(`#/p/${item.id}/q/1`)}>
                            讲评
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
