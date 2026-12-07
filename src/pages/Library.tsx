import { useEffect, useMemo, useState } from "react";
import type { Summary } from "../types";
import { formatTime } from "../lib/api";
import { Icon } from "../components/Icon";

type Props = {
  items: Summary[] | null;
  error: string | null;
  today: string[];
  onNavigate: (hash: string) => void;
  onAddToToday: (id: string) => void;
};

const secId = (book: string, unit: string) => `sec-${book}-${unit}`.replace(/\s+/g, "-");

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

  const sections = useMemo(
    () => books.flatMap(([book, units]) => units.map(([unit]) => ({ book, unit }))),
    [books],
  );

  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const nodes = Array.from(document.querySelectorAll<HTMLElement>("[data-sec]"));
      let current: string | null = null;
      for (const node of nodes) {
        if (node.getBoundingClientRect().top <= 170) current = node.dataset.sec ?? null;
      }
      const atEnd = window.innerHeight + window.scrollY >= document.body.scrollHeight - 8;
      if (atEnd && nodes.length) current = nodes[nodes.length - 1].dataset.sec ?? current;
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [sections]);

  function jump(book: string, unit: string) {
    const el = document.getElementById(secId(book, unit));
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="wrap">
      <header className="page-head">
        <h1>素材库</h1>
        <p>
          按教材和章节分层。挑好练习去「备课室」排今天的顺序。
          {items ? ` 共 ${items.length} 条。` : ""}
        </p>
      </header>

      {sections.length > 0 && (
        <nav className="index-bar" aria-label="章节索引">
          {sections.map(({ book, unit }) => {
            const key = secId(book, unit);
            return (
              <button
                key={key}
                className={`index-chip${active === key ? " on" : ""}`}
                onClick={() => jump(book, unit)}
              >
                {book} · {unit}
              </button>
            );
          })}
        </nav>
      )}

      {error && <div className="card notice error">{error}</div>}
      {!items && !error && <div className="card notice">正在读取内容…</div>}

      {books.map(([book, units]) => (
        <section className="book" key={book}>
          <h2 className="book-title">{book}</h2>
          {units.map(([unit, list]) => (
            <div className="unit" key={unit} id={secId(book, unit)} data-sec={secId(book, unit)}>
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
                        <Icon name={inPlanned ? "check" : "plus"} size={16} />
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
