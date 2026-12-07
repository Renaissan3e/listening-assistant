import { useContent } from "../lib/useContent";
import { ModeSwitch } from "../components/ModeSwitch";

type Props = {
  id: string;
  onNavigate: (hash: string) => void;
};

export function AnswersPage({ id, onNavigate }: Props) {
  const { content, error } = useContent(id);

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

  return (
    <div className="wrap wide">
      <header className="page-head row-head">
        <div>
          <div className="kicker">
            {content.book} · {content.unit}
          </div>
          <h1 className="title small">{content.title} · 答案</h1>
          <p className="sub">先让学生对照答案自己批改，再进入讲评。</p>
        </div>
        <ModeSwitch id={id} mode="answers" />
      </header>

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
  );
}
