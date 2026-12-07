import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Transcript } from "../components/Transcript";
import { Progress } from "../components/Progress";
import { Icon } from "../components/Icon";
import { audioUrl, formatTime } from "../lib/api";
import { useCachedAudio } from "../lib/useCachedAudio";
import { useContent } from "../lib/useContent";
import { usePlayer } from "../lib/usePlayer";
import { CacheBadge } from "./Practice";

type Props = {
  id: string;
  q: number;
  onNavigate: (hash: string) => void;
};

type Range = { from: number; to: number };

export function ReviewPage({ id, q, onNavigate }: Props) {
  const { content, error } = useContent(id);
  const audio = useCachedAudio(content ? audioUrl(content.audio) : null);
  const player = usePlayer(audio.url);
  const { time, playing, toggle, play, seek } = player;
  const [showText, setShowText] = useState(true);

  const question = content?.questions.find((item) => item.no === q) ?? content?.questions[0];
  const total = content?.questions.length ?? 0;

  // The player can be showing either this question's segment or its (shared)
  // passage. The transport follows whichever range is active.
  const questionRange = useMemo<Range | null>(
    () => (question ? { from: question.from, to: question.to } : null),
    [question],
  );
  const [range, setRange] = useState<Range | null>(questionRange);

  useEffect(() => {
    if (questionRange) setRange(questionRange);
  }, [questionRange]);

  const playQuestion = useCallback(() => {
    if (!questionRange) return;
    setRange(questionRange);
    play(questionRange.from, questionRange.to);
  }, [play, questionRange]);

  const playPassage = useCallback(() => {
    if (!question?.passage) return;
    const next = { from: question.passage.from, to: question.passage.to };
    setRange(next);
    play(next.from, next.to);
  }, [play, question]);

  const go = useCallback(
    (no: number) => {
      if (!question) return;
      const next = Math.min(total, Math.max(1, no));
      if (next === question.no) {
        playQuestion();
        return;
      }
      onNavigate(`#/p/${id}/q/${next}`);
    },
    [id, onNavigate, playQuestion, question, total],
  );

  // Entering 讲评 waits for the teacher; moving to another question plays it.
  const entered = useRef(false);
  useEffect(() => {
    if (!audio.url || !questionRange) return;
    setRange(questionRange);
    if (!entered.current) {
      entered.current = true;
      return;
    }
    play(questionRange.from, questionRange.to);
  }, [audio.url, questionRange, play]);

  useEffect(() => {
    if (!content || !question) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (e.code === "Space") {
        e.preventDefault();
        if (range) toggle(range.from, range.to);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        go(question.no + 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        go(question.no - 1);
      } else if (/^[1-9]$/.test(e.key)) {
        const no = Number(e.key);
        if (no <= total) {
          e.preventDefault();
          go(no);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [content, go, question, range, toggle, total]);

  if (error) {
    return (
      <div className="wrap">
        <div className="card notice error">{error}</div>
      </div>
    );
  }
  if (!content || !question || !range) {
    return (
      <div className="wrap">
        <div className="card notice">正在读取内容…</div>
      </div>
    );
  }

  const length = Math.max(0.1, range.to - range.from);
  const position = Math.min(length, Math.max(0, time - range.from));
  const atEnd = position >= length - 0.3;

  const onPassage =
    !!question.passage &&
    question.passage.standalone &&
    Math.abs(range.from - question.passage.from) < 0.01 &&
    Math.abs(range.to - question.passage.to) < 0.01;

  return (
    <div className="wrap">
      <header className="review-head">
        <div>
          <div className="kicker">
            {content.book} · {content.unit} · {content.title}
          </div>
          <h1 className="title small">
            第 {question.no} 题 <span className="muted">/ 共 {total} 题</span>
          </h1>
        </div>
        <div className="review-head-actions">
          <CacheBadge audio={audio} />
        </div>
      </header>

      <div className="review">
        <div className="review-main">
          {(question.stem || question.options?.length) && (
            <section className="card question-card">
              <div className="q-kicker">第 {question.no} 题</div>
              {question.stem && <p className="q-stem">{question.stem}</p>}
              {!!question.options?.length && (
                <ul className="q-options">
                  {question.options.map((option, i) => (
                    <li key={i}>
                      <span className="q-opt-label">{"abcdefgh"[i] ?? i + 1}</span>
                      {option}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <section className={`card shot-card${showText ? "" : " collapsed"}`}>
            <button className="shot-head" onClick={() => setShowText((v) => !v)}>
              <span className="shot-title">听力原文</span>
              <span className="shot-toggle">{showText ? "收起" : "展开"}</span>
            </button>
            {showText && (
              question.transcript ? (
                <div className="shot-body">
                  <svg
                    className="shot"
                    viewBox={`0 ${question.transcript.top} ${question.transcript.width} ${
                      question.transcript.bottom - question.transcript.top
                    }`}
                    preserveAspectRatio="xMidYMin meet"
                    role="img"
                    aria-label="听力原文截图"
                  >
                    <image
                      href={new URL(question.transcript.image, document.baseURI).href}
                      width={question.transcript.width}
                      height={question.transcript.height}
                    />
                  </svg>
                </div>
              ) : (
                <div className="shot-body text-body">
                  <Transcript lines={question.lines} time={time} />
                </div>
              )
            )}
          </section>
        </div>

        <aside className="review-aside">
          <div className="card aside-card">
            <div className="aside-label">题号</div>
            <div className="qgrid">
              {content.questions.map((item) => (
                <button
                  key={item.no}
                  className={`qbtn${item.no === question.no ? " active" : ""}`}
                  onClick={() => go(item.no)}
                >
                  {item.no}
                </button>
              ))}
            </div>
            {question.passage?.standalone && (
              <button className={`btn wide${onPassage ? " on" : ""}`} onClick={playPassage}>
                重听播报段
              </button>
            )}
            <p className="hint">点题号直接播这一题，播完自动停。</p>
          </div>
        </aside>
      </div>

      <div className="transport">
        <div className="transport-progress">
          <Progress value={position} max={length} onSeek={(t) => seek(range.from + t)} />
          <div className="time-row">
            <span>{formatTime(position)}</span>
            <span>{formatTime(length)}</span>
          </div>
        </div>

        <div className="transport-actions">
          <button className="btn icon" onClick={() => go(question.no - 1)} disabled={question.no <= 1} aria-label="上一题">
            <Icon name="prev" size={20} />
          </button>
          <button
            className="btn primary"
            onClick={() => toggle(range.from, range.to)}
            disabled={!audio.url}
          >
            <Icon name={playing ? "pause" : "play"} size={16} />
            {playing ? "暂停" : atEnd ? "再播一遍" : "播放"}
          </button>
          <button className="btn" onClick={playQuestion}>
            <Icon name="replay" size={16} /> 重播
          </button>
          <button
            className="btn icon"
            onClick={() => go(question.no + 1)}
            disabled={question.no >= total}
            aria-label="下一题"
          >
            <Icon name="next" size={20} />
          </button>
        </div>
      </div>
    </div>
  );
}
