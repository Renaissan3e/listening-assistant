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
            {items && items.length > 0 ? ` 共 ${items.length} 条。` : ""}
          </p>
        </div>
        {today.length > 0 && (
          <div className="head-actions">
            <button className="btn ghost" onClick={() => onNavigate("#/today")}>
              去备课室 · {today.length} 条
            </button>
          </div>
        )}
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

      {!items && !error && (
        <div className="skeleton-grid">
          {Array.from({ length: 6 }, (_, i) => (
            <div className="skeleton skeleton-card" key={i} />
          ))}
        </div>
      )}

      {items && items.length === 0 && (
        <div className="card empty">
          <b>素材库里还没有练习</b>
          <p>导入一条练习需要它的 mp3 和一张原文截图。</p>
          <button className="btn primary" onClick={() => onNavigate("#/prep")}>
            去素材导入
          </button>
        </div>
      )}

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
                      <h3>{item.title}</h3>
                      <div className="card-meta">
                        {item.questionCount} 题 · {formatTime(item.duration)}
                        {item.local && <span className="pill on">本机</span>}
                        {item.localNote && (
                          <span className="pill warn" title={item.localNote}>
                            待核对
                          </span>
                        )}
                      </div>
                      <div className="pc-row">
                        <button
                          className={`btn btn--add${inPlanned ? " is-in" : ""}`}
                          onClick={() => onAddToToday(item.id)}
                          disabled={inPlanned}
                        >
                          <Icon name={inPlanned ? "check" : "plus"} size={16} />
                          {inPlanned ? "已在备课室" : "加入备课室"}
                        </button>
                        <span className="spacer" />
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
