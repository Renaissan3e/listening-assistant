import { useState } from "react";
import { Icon } from "../components/Icon";
import { useContent } from "../lib/useContent";
import { useNextItem } from "../lib/nextItem";

type Props = {
  id: string;
  onNavigate: (hash: string) => void;
};

export function AnswersPage({ id, onNavigate }: Props) {
  const { content, error, reload } = useContent(id);
  const nextItem = useNextItem(id);
  const [zoom, setZoom] = useState(1);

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
          <section className="card pane">
            <div className="pane-body">
              <div className="skeleton" style={{ height: "100%" }} />
            </div>
          </section>
        </div>
      </div>
    );
  }

  const back = () => onNavigate(`#/p/${id}`);

  return (
    <div className="frame frame--app">
      <header className="frame__head">
        <div>
          <div className="kicker">
            {content.book} · {content.unit}
          </div>
          <h1>{content.title} · 答案</h1>
          <p>先让学生对照答案自己批改，再进入讲评。</p>
        </div>
      </header>

      <div className="frame__body">
        <section className="card pane">
          <header className="pane-head">
            <span className="pane-title">题目页（含答案）</span>
            {content.sheet && (
              <div className="zoom-ctl" role="group" aria-label="题目页大小">
                {[1, 1.5, 2].map((value) => (
                  <button
                    key={value}
                    className={`seg-btn${zoom === value ? " on" : ""}`}
                    onClick={() => setZoom(value)}
                  >
                    {value === 1 ? "适应宽度" : `${value}×`}
                  </button>
                ))}
              </div>
            )}
          </header>
          {content.sheet ? (
            <div className="pane-body">
              <img
                className="shot"
                style={{ width: `${zoom * 100}%` }}
                src={new URL(content.sheet.image, document.baseURI).href}
                alt={`${content.title} 的题目页，答案已标出`}
              />
            </div>
          ) : (
            <div className="pane-body">
              <div className="empty">
                <b>这条练习还没有题目页</b>
                <p>没有题目页就对照不了答案，先回到练习播放一遍吧。</p>
                <button className="btn primary" onClick={back}>
                  回到练习
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="actionbar">
        <div className="actionbar__actions">
          <button className="btn" onClick={back}>
            回到练习
          </button>
          <button className="btn primary" onClick={() => onNavigate(`#/p/${id}/q/1`)}>
            开始讲评
          </button>
        </div>

        {nextItem && (
          <div className="actionbar__next">
            <button
              className="btn ghost"
              onClick={() => onNavigate(`#/p/${nextItem.id}/q/1`)}
              title={`下一条：${nextItem.book} · ${nextItem.unit} · ${nextItem.title}`}
            >
              下一条 · {nextItem.title} <Icon name="next" size={18} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
