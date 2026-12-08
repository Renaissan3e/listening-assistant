import { useContent } from "../lib/useContent";

type Props = {
  id: string;
  onNavigate: (hash: string) => void;
};

export function AnswersPage({ id, onNavigate }: Props) {
  const { content, error } = useContent(id);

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
        {content.sheet ? (
          <div className="card sheet-view">
            <img
              className="sheet-img"
              src={new URL(content.sheet.image, document.baseURI).href}
              alt={`${content.title} 的题目页，答案已标出`}
            />
          </div>
        ) : (
          <div className="card notice">这条练习还没有题目页。</div>
        )}

        <div className="practice-actions">
          <button className="btn primary" onClick={() => onNavigate(`#/p/${id}/q/1`)}>
            开始讲评
          </button>
          <button className="btn" onClick={() => onNavigate(`#/p/${id}`)}>
            回到练习
          </button>
        </div>
      </div>
    </div>
  );
}
