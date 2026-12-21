import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Progress } from "../components/Progress";
import { Icon } from "../components/Icon";
import { NowLine } from "../components/NowLine";
import { Transcript } from "../components/Transcript";
import { audioUrl, formatTime } from "../lib/api";
import { useCachedAudio } from "../lib/useCachedAudio";
import { useContent } from "../lib/useContent";
import { usePlayer } from "../lib/usePlayer";
import { useNextItem } from "../lib/nextItem";
import { useShotFollow } from "../lib/shotRows";
import { gridLabel, isWholePassage, printedTotal, questionLabel } from "../lib/covers";

type Props = {
  id: string;
  q: number;
  onNavigate: (hash: string) => void;
};

type Range = { from: number; to: number };

/** 题目：播到提示音就停；答题中：连 8 秒答题留白一起播完。 */
type Phase = "question" | "answer";

type Saved = { q: number; time: number; showText: boolean };
type Store = Record<string, Saved>;

const SAVE_KEY = "listening.review.v1";

function readStore(): Store {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    const value = raw ? JSON.parse(raw) : {};
    return value && typeof value === "object" ? (value as Store) : {};
  } catch {
    return {};
  }
}

function writeSaved(id: string, saved: Saved) {
  try {
    const store = readStore();
    store[id] = saved;
    localStorage.setItem(SAVE_KEY, JSON.stringify(store));
  } catch {
    /* quota or private mode: the session still works, it just will not resume */
  }
}

function sameRange(range: Range | null, other: Range | null): boolean {
  return (
    range != null &&
    other != null &&
    Math.abs(range.from - other.from) < 0.01 &&
    Math.abs(range.to - other.to) < 0.01
  );
}

export function ReviewPage({ id, q, onNavigate }: Props) {
  const { content, error, reload } = useContent(id);
  const audio = useCachedAudio(content ? audioUrl(content.audio) : null);
  const player = usePlayer(audio.url);
  const { time, playing, error: playError, fatal, toggle, play, pause, seek, setStop } = player;
  // Phones start with the transcript folded; the stage keeps an "展开原文" key.
  const [showText, setShowText] = useState(
    () => !window.matchMedia("(max-width: 640px)").matches,
  );
  const [zoom, setZoom] = useState(1);
  const [phase, setPhase] = useState<Phase>("question");
  const nextItem = useNextItem(id);

  const downloading = audio.status === "loading";
  const blocked = !audio.url || downloading || fatal;
  const blockedWhy = fatal
    ? playError ?? "音频不可用"
    : downloading
      ? `音频还在下载 ${Math.round(audio.progress * 100)}%`
      : audio.problem ?? "音频不可用";

  const question = content?.questions.find((item) => item.no === q) ?? content?.questions[0];
  const total = content?.questions.length ?? 0;

  // 讲评 stops at the beep, not at the end of the 8-second answer pause.
  // Older data has beep === to, in which case nothing changes.
  const stopAt = useMemo(() => {
    if (!question) return null;
    const beep = question.beep;
    return beep != null && beep > question.from && beep < question.to ? beep : question.to;
  }, [question]);

  const questionRange = useMemo<Range | null>(
    () => (question && stopAt != null ? { from: question.from, to: stopAt } : null),
    [question, stopAt],
  );
  const answerRange = useMemo<Range | null>(
    () => (question ? { from: question.from, to: question.to } : null),
    [question],
  );
  const canAnswer =
    question != null && stopAt != null && question.to > stopAt + 0.2;
  const phaseRange = phase === "answer" && canAnswer ? answerRange : questionRange;

  const [range, setRange] = useState<Range | null>(questionRange);

  const playLine = useCallback(
    (from: number, to: number) => {
      const cap = range ? range.to : to;
      play(from, Math.min(to, cap));
    },
    [play, range],
  );

  const playQuestion = useCallback(() => {
    if (!phaseRange) return;
    setRange(phaseRange);
    play(phaseRange.from, phaseRange.to);
  }, [play, phaseRange]);

  const playPassage = useCallback(() => {
    if (!question?.passage) return;
    const next = { from: question.passage.from, to: question.passage.to };
    setPhase("question");
    setRange(next);
    play(next.from, next.to);
  }, [play, question]);

  const locate = useCallback(() => {
    if (!phaseRange) return;
    setRange(phaseRange);
    pause();
    seek(phaseRange.from);
  }, [phaseRange, pause, seek]);

  const go = useCallback(
    (no: number) => {
      if (!question) return;
      const next = Math.min(total, Math.max(1, no));
      if (next === question.no) {
        locate();
        return;
      }
      onNavigate(`#/p/${id}/q/${next}`);
    },
    [id, locate, onNavigate, question, total],
  );

  const toggleText = () => setShowText((v) => !v);

  // ── resume after a reload or a crash ──────────────────────────────────────
  const restoreRef = useRef<number | null>(null);
  const entered = useRef(false);

  useEffect(() => {
    const saved = readStore()[id];
    if (!saved) return;
    setShowText(saved.showText !== false);
    restoreRef.current = saved.q === q ? saved.time : null;
    // Only when the exercise changes; question changes keep the live state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const latest = useRef({ id, q, time, showText: true });

  useEffect(() => {
    latest.current = { id, q, time, showText };
  });

  const flush = useCallback(() => {
    // 等到音频就绪、定位 effect 消费完 restoreRef 之后再写：挂载时的 time=0
    // 不能把上一次保存的播放位置覆盖掉。
    if (!entered.current) return;
    const now = latest.current;
    writeSaved(now.id, { q: now.q, time: now.time, showText: now.showText });
  }, []);

  // The hidden-text flag and the question are cheap and matter most, so they
  // are written straight away; only the playhead is throttled.
  useEffect(() => {
    flush();
  }, [id, q, showText, flush]);

  useEffect(() => {
    const handle = window.setTimeout(flush, 250);
    return () => window.clearTimeout(handle);
  }, [time, flush]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [flush]);

  // Locating a question only moves the playhead; the teacher presses play.
  // Changing 题目/答题中 does NOT run this: it only retargets the stop point.
  // Wait for audio.url before consuming the restore point: the cached-audio hook
  // resolves after the first content render, and its src change resets time to 0.
  useEffect(() => {
    if (!questionRange) return;
    setPhase("question");
    setRange(questionRange);
    if (!audio.url) return;
    if (!entered.current) {
      entered.current = true;
      const saved = restoreRef.current;
      restoreRef.current = null;
      if (saved != null && saved > questionRange.from + 0.2 && saved < questionRange.to - 0.2) {
        pause();
        seek(saved);
      } else {
        pause();
        seek(questionRange.from);
      }
      return;
    }
    pause();
    seek(questionRange.from);
  }, [audio.url, questionRange, pause, seek]);

  // ── keyboard ──────────────────────────────────────────────────────────────
  const digits = useRef<{ buf: string; timer: number | null }>({ buf: "", timer: null });

  const pushDigit = useCallback(
    (digit: string) => {
      const state = digits.current;
      state.buf += digit;
      if (state.timer != null) window.clearTimeout(state.timer);
      const commit = () => {
        const value = Number(state.buf);
        state.buf = "";
        state.timer = null;
        if (value >= 1 && value <= total) go(value);
      };
      const value = Number(state.buf);
      // A second digit can only help while it could still land inside the set.
      if (state.buf.length >= String(total).length || value * 10 > total) commit();
      else state.timer = window.setTimeout(commit, 600);
    },
    [go, total],
  );

  useEffect(() => {
    if (!content || !question) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"].includes(target.tagName) ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        if (!blocked && range) toggle(range.from, range.to);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        go(question.no + 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        go(question.no - 1);
      } else if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        pushDigit(e.key);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [blocked, content, go, pushDigit, question, range, toggle]);

  // ── screenshot follow ─────────────────────────────────────────────────────
  const bodyRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const shot = question?.transcript;
  // Passing 0 while collapsed makes the follow effect run again on expand, so a
  // paused question scrolls straight back to the current word.
  useShotFollow(shot, question?.lines ?? [], time, bodyRef, svgRef, showText ? zoom : 0);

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
  if (!content || !question || !range) {
    return (
      <div className="frame frame--app">
        <header className="frame__head">
          <div className="head-title">
            <div className="skeleton" style={{ width: "180px", height: "12px" }} />
            <div className="skeleton" style={{ width: "260px", height: "26px", marginTop: "8px" }} />
          </div>
          <div className="head-grid">
            {Array.from({ length: content?.questions.length ?? 8 }, (_, i) => (
              <div
                className="skeleton"
                key={i}
                style={{ width: "56px", height: "56px", flex: "0 0 auto" }}
              />
            ))}
          </div>
          <div className="skeleton head-count" style={{ width: "120px", height: "30px" }} />
        </header>
        <section className="card stage">
          <header className="stage-head">
            <div className="skeleton" style={{ width: "160px", height: "16px" }} />
          </header>
          <div className="review-body">
            <div className="skeleton" style={{ height: "100%" }} />
          </div>
        </section>
      </div>
    );
  }

  const length = Math.max(0.1, range.to - range.from);
  const position = Math.min(length, Math.max(0, time - range.from));
  const atEnd = position >= length - 0.3;

  const onPassage =
    !!question.passage &&
    question.passage.standalone &&
    sameRange(range, { from: question.passage.from, to: question.passage.to });
  const onAnswerRange = sameRange(range, answerRange);

  const answerLeft =
    phase === "answer" && onAnswerRange && time >= question.beep && time < question.to
      ? Math.max(0, question.to - time)
      : null;
  const answerIn = answerLeft != null ? Math.max(1, Math.floor(answerLeft)) : null;

  const playLabel = downloading
    ? `下载中 ${Math.round(audio.progress * 100)}%`
    : playing
      ? "暂停"
      : atEnd
        ? phase === "answer" && onAnswerRange
          ? "再答一遍"
          : "再播一遍"
        : phase === "answer" && onAnswerRange
          ? "开始答题"
          : "播放题目";

  const choosePhase = (next: Phase) => {
    if (next === phase) return;
    if (next === "answer" && !canAnswer) return;
    const nextRange = next === "answer" ? answerRange : questionRange;
    if (!nextRange) return;
    setPhase(next);
    setRange(nextRange);
    if (onPassage) {
      pause();
      seek(nextRange.from);
      return;
    }
    if (playing) {
      if (time >= nextRange.to - 0.02) {
        pause();
        seek(nextRange.to);
      } else {
        // Retarget the stop point in place: 题目→答题中 keeps playing past the
        // beep into the pause; 答题中→题目 stops right at the beep.
        setStop(nextRange.to);
      }
      return;
    }
    if (time > nextRange.to || time < nextRange.from) {
      seek(time > nextRange.to ? nextRange.to : nextRange.from);
    }
  };

  const whole = isWholePassage(content.questions);
  const countLabel = whole
    ? "整篇访谈"
    : `${questionLabel(question)} / 共 ${printedTotal(content.questions) ?? total} 题`;

  return (
    <div className="frame frame--app">
      <header className="frame__head">
        <div className="head-title">
          <div className="kicker">
            {content.book} · {content.unit}
          </div>
          <h1 title={content.title}>{content.title}</h1>
        </div>

        <div className="head-grid" role="group" aria-label="题号">
          {content.questions.map((item) => (
            <button
              key={item.no}
              className={`qkey${item.no === question.no ? " active" : ""}`}
              onClick={() => go(item.no)}
              aria-label={questionLabel(item)}
              aria-current={item.no === question.no ? "step" : undefined}
            >
              {gridLabel(item)}
            </button>
          ))}
        </div>

        <span className="pill head-count">{countLabel}</span>
      </header>

      <section className="card stage">
        <header className="stage-head">
          <div className="stage-title">
            <span className="stage-name">听力原文</span>
            {showText && <span className="stage-hint">逐词跟读 · 点词跳转</span>}
          </div>
          <div className="stage-tools">
            {showText && shot && (
              <div className="zoom-ctl" role="group" aria-label="原文大小">
                {[1, 1.5, 2].map((value) => (
                  <button
                    type="button"
                    key={value}
                    className={`seg-btn${zoom === value ? " on" : ""}`}
                    onClick={() => setZoom(value)}
                    aria-pressed={zoom === value}
                  >
                    {value === 1 ? "适应宽度" : `${value}×`}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              className="stage-toggle"
              onClick={toggleText}
              aria-expanded={showText}
              aria-label={showText ? "收起听力原文" : "展开听力原文"}
            >
              {showText ? "收起" : "展开原文"}
            </button>
          </div>
        </header>

        {showText ? (
          <>
            {shot && (
              <NowLine
                lines={question.lines}
                time={time}
                onSeek={seek}
                onPlayLine={playLine}
                answerIn={answerIn}
              />
            )}

            {shot ? (
              <div className="review-body" ref={bodyRef}>
                <svg
                  className="shot"
                  ref={svgRef}
                  style={{ width: `${zoom * 100}%` }}
                  viewBox={`0 ${shot.top} ${shot.width} ${shot.bottom - shot.top}`}
                  preserveAspectRatio="xMidYMin meet"
                  role="img"
                  aria-label="听力原文截图"
                >
                  <image
                    href={new URL(shot.image, document.baseURI).href}
                    width={shot.width}
                    height={shot.height}
                  />
                </svg>
              </div>
            ) : (
              <div className="review-body text-body" ref={bodyRef}>
                {question.lines.length > 0 ? (
                  <Transcript
                    lines={question.lines}
                    time={time}
                    onSeek={seek}
                    onPlayLine={playLine}
                  />
                ) : (
                  <p className="hint">这条练习没有原文区域。</p>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="blind">
            <div className="blind-card">
              <div className="blind-title">盲听中</div>
              <p className="blind-hint">原文已收起，先专心听；需要时再展开。</p>
              <button type="button" className="btn primary" onClick={toggleText}>
                展开原文
              </button>
            </div>
          </div>
        )}
      </section>

      <div className="actionbar">
        <div className="actionbar__timeline">
          <Progress
            value={position}
            max={length}
            ticks={
              phase === "answer" && onAnswerRange && question.beep > range.from && question.beep < range.to
                ? [question.beep - range.from]
                : []
            }
            tickLabels={["答题"]}
            onSeek={(t) => seek(range.from + t)}
            label={phase === "answer" && onAnswerRange ? "题目加答题留白进度" : "本段进度"}
          />
          <div className="time-row">
            <span>{formatTime(position)}</span>
            {answerIn != null && (
              <span className="answer-now">答题中 · 还剩 {answerIn} 秒</span>
            )}
            <span>{formatTime(length)}</span>
          </div>
        </div>

        <div className="actionbar__controls">
          <div className="actionbar__nav">
            <button
              className="btn"
              onClick={() => go(question.no - 1)}
              disabled={question.no <= 1}
            >
              <Icon name="prev" size={20} /> 上一题
            </button>
            <button
              className="btn"
              onClick={() => go(question.no + 1)}
              disabled={question.no >= total}
            >
              下一题 <Icon name="next" size={20} />
            </button>
          </div>

          <div className="actionbar__play">
            <div className="phase-switch" role="group" aria-label="播放范围">
              <button
                type="button"
                className={`phase-btn${phase === "question" ? " on" : ""}`}
                onClick={() => choosePhase("question")}
                aria-pressed={phase === "question"}
                title="只播题目，到提示音就停"
              >
                题目
              </button>
              <button
                type="button"
                className={`phase-btn${phase === "answer" ? " on" : ""}`}
                onClick={() => choosePhase("answer")}
                aria-pressed={phase === "answer"}
                disabled={!canAnswer}
                title={
                  canAnswer
                    ? "连答题留白一起播，留出 8 秒给学生作答"
                    : "这条练习没有单独的答题留白"
                }
              >
                答题中
              </button>
            </div>
            <button
              className="btn primary btn--play"
              onClick={() => toggle(range.from, range.to)}
              disabled={blocked}
              aria-label={blocked ? `不能播放：${blockedWhy}` : playLabel}
            >
              <Icon name={playing ? "pause" : "play"} size={20} />
              {playLabel}
            </button>
            <button className="btn" onClick={playQuestion}>
              <Icon name="replay" size={18} /> 重播
            </button>
            {question.passage?.standalone && (
              <button
                className={`btn${onPassage ? " on" : ""}`}
                onClick={playPassage}
                aria-pressed={onPassage}
              >
                重听播报段
              </button>
            )}
          </div>

          <div className="actionbar__next">
            {nextItem && (
              <button
                className="btn ghost"
                onClick={() => onNavigate(`#/p/${nextItem.id}/q/1`)}
                title={`下一条：${nextItem.book} · ${nextItem.unit} · ${nextItem.title}`}
              >
                <span className="actionbar__next-label">下一条 · {nextItem.title}</span>
                <Icon name="next" size={18} />
              </button>
            )}
          </div>
        </div>

        {blocked && (
          <div className={fatal ? "actionbar__note bad" : "actionbar__note"}>
            不能播放：{blockedWhy}
          </div>
        )}
      </div>
    </div>
  );
}
