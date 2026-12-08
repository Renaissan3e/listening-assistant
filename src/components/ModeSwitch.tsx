type Mode = "practice" | "answers" | "review";

type Props = {
  id: string;
  mode: Mode;
  /** Question to land on when switching to 讲评. */
  q?: number;
};

const LABELS: Record<Mode, string> = {
  practice: "练习",
  answers: "答案",
  review: "讲评",
};

export function ModeSwitch({ id, mode, q = 1 }: Props) {
  const go = (hash: string) => {
    if (window.location.hash !== hash) window.location.hash = hash;
  };
  const targets: Record<Mode, string> = {
    practice: `#/p/${id}`,
    answers: `#/p/${id}/answers`,
    review: `#/p/${id}/q/${q}`,
  };

  return (
    <div className="mode-switch" role="tablist" aria-label="模式">
      {(Object.keys(LABELS) as Mode[]).map((key) => (
        <button
          key={key}
          role="tab"
          aria-selected={mode === key}
          className={`seg-btn seg-btn--mode${mode === key ? " on" : ""}`}
          onClick={() => go(targets[key])}
        >
          {LABELS[key]}
        </button>
      ))}
    </div>
  );
}
