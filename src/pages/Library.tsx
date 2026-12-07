import { useMemo } from "react";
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
    <div className="wrap">
      <header className="page-head row-head">
        <div>
          <h1>素材库</h1>
          <p>
            按教材和章节分层。上课前把要讲的加进今日清单。
            {items ? ` 共 ${items.length} 条练习。` : ""}
          </p>
        </div>
        <button className="btn" onClick={() => onNavigate("#/today")}>
          今日清单{today.length > 0 ? ` · ${today.length}` : ""}
        </button>
      </header>

      {error && <div className="card notice error">{error}</div>}
      {!items && !error && <div className="card notice">正在读取内容…</div>}

      {books.map(([book, units]) => (
        <section className="book" key={book}>
          <h2 className="book-title">{book}</h2>
          {units.map(([unit, list]) => (
            <div className="unit" key={unit}>
              <div className="unit-title">{unit}</div>
              <div className="grid-cards">
                {list.map((item) => {
                  const inToday = today.includes(item.id);
                  return (
                    <article className="card practice-card" key={item.id}>
                      <button
                        className={`card-add${inToday ? " on" : ""}`}
                        onClick={() => onAddToToday(item.id)}
                        disabled={inToday}
                        aria-label={inToday ? "已在今日清单" : "加入今日清单"}
                      >
                        <span className="tip">{inToday ? "已在今日清单" : "加入今日清单"}</span>
                        {inToday ? "✓" : "+"}
                      </button>
                      <h3>{item.title}</h3>
                      <div className="card-meta">
                        <span>{item.questionCount} 段</span>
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
