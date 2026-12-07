import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Progress } from "../components/Progress";
import { Icon } from "../components/Icon";
import { ModeSwitch } from "../components/ModeSwitch";
import { audioUrl, formatTime, loadIndex } from "../lib/api";
import { useCachedAudio } from "../lib/useCachedAudio";
import { useContent } from "../lib/useContent";
import { usePlayer } from "../lib/usePlayer";
import { useToday } from "../lib/today";
import { useShotFollow } from "../lib/shotRows";
import { gridLabel, isWholePassage, printedTotal, questionLabel } from "../lib/covers";
import { audioNotice } from "../lib/audioNotice";
import { lineText } from "../lib/lines";
import type { Summary } from "../types";
import { CacheBadge } from "./Practice";

type Props = {
  id: string;
  q: number;
  onNavigate: (hash: string) => void;
};

type Range = { from: number; to: number };

type Saved = { q: number; time: number; showText: boolean };
type Store = Record<string, Saved>;

const SAVE_KEY = "listening.review.v1";

// Below this width the printed page fits the screen at about 11 px, which is too
// small to read from the back of a classroom. Narrow screens open at 1.5×; the
// teacher can still switch back to 适应宽度.
const NARROW_QUERY = "(max-width: 1099px)";

function defaultZoom(): number {
  if (typeof window === "undefined" || !window.matchMedia) return 1;
  return window.matchMedia(NARROW_QUERY).matches ? 1.5 : 1;
}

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

export function ReviewPage({ id, q, onNavigate }: Props) {
  const { content, error } = useContent(id);
  const audio = useCachedAudio(content ? audioUrl(content.audio) : null);
  const player = usePlayer(audio.url);
  const { time, playing, error: playError, fatal, toggle, play, pause, seek } = player;
  const [showText, setShowText] = useState(true);
  const [showSheet, setShowSheet] = useState(true);
  const [zoom, setZoom] = useState(defaultZoom);
  const [zoomChosen, setZoomChosen] = useState(false);
  const [items, setItems] = useState<Summary[] | null>(null);
  const today = useToday();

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

  const locate = useCallback(() => {
    if (!questionRange) return;
    setRange(questionRange);
    pause();
    seek(questionRange.from);
  }, [questionRange, pause, seek]);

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

  useEffect(() => {
    if (zoomChosen) return;
    if (typeof window === "undefined" || !window.matchMedia) return;
    const narrow = window.matchMedia(NARROW_QUERY);
    const apply = () => setZoom(narrow.matches ? 1.5 : 1);
    apply();
    narrow.addEventListener("change", apply);
    return () => narrow.removeEventListener("change", apply);
  }, [zoomChosen]);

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

  const latest = useRef({ id, q, time, showText });

  useEffect(() => {
    latest.current = { id, q, time, showText };
  });

  const flush = useCallback(() => {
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
  useEffect(() => {
    if (!questionRange) return;
    setRange(questionRange);
    if (!entered.current) {
      entered.current = true;
      const saved = restoreRef.current;
      restoreRef.current = null;
      if (saved != null && saved > questionRange.from + 0.2 && saved < questionRange.to - 0.2) {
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
      } else if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        pushDigit(e.key);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [content, go, pushDigit, question, range, toggle]);

  // ── today's list, for the "next exercise" button ──────────────────────────
  useEffect(() => {
    let alive = true;
    loadIndex()
      .then((list) => {
        if (alive) setItems(list);
      })
      .catch(() => {
        if (alive) setItems([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  const nextItem = useMemo(() => {
    if (!items) return null;
    const list = today.ids
      .map((each) => items.find((item) => item.id === each))
      .filter((item): item is Summary => Boolean(item));
    const at = list.findIndex((item) => item.id === id);
    return at >= 0 && at + 1 < list.length ? list[at + 1] : null;
  }, [items, today.ids, id]);

  // ── screenshot follow ─────────────────────────────────────────────────────
  const bodyRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const shot = question?.transcript;
  useShotFollow(shot, question?.lines ?? [], time, bodyRef, svgRef, zoom);

  if (error) {
    return (
      <div className="wrap wide force-light">
        <div className="card notice error">{error}</div>
      </div>
    );
  }
  if (!content || !question || !range) {
    return (
      <div className="wrap wide force-light">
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

  const stem = question.stem?.trim() ?? "";
  const fallbackStem = stem
    ? null
    : (question.lines.find((line) => line.kind === "question") ?? null);
  const fallbackText = fallbackStem ? lineText(fallbackStem) : "";
  const showQuestionCard = !!(stem || fallbackText || question.options?.length);

  const downloading = audio.status === "loading";
  const blocked = !audio.url || downloading || fatal;
  const blockedWhy = fatal
    ? playError ?? "音频不可用"
    : downloading
      ? "音频还在下载"
      : audio.problem ?? "音频不可用";
  const playLabel = downloading
    ? `下载中 ${Math.round(audio.progress * 100)}%`
    : playing
      ? "暂停"
      : atEnd
        ? "再播一遍"
        : "播放";

  const notice = audioNotice(audio, playError);

  // A pause that covers several printed questions is labelled with the printed
  // numbers, so the count on screen is the count on the student's page.
  const whole = isWholePassage(content.questions);
  const printed = printedTotal(content.questions);
  const headLabel = whole
    ? `整篇访谈（印刷${questionLabel(question)}）`
    : questionLabel(question);

  return (
    <div className="wrap wide review-wrap force-light">
      <header className="review-head">
        <div className="review-head-main">
          <div className="kicker">
            {content.book} · {content.unit} · {content.title}
          </div>
          <h1 className="title small">
            {headLabel}
            {!whole && <span className="muted"> / 共 {printed ?? total} 题</span>}
          </h1>
        </div>

        <div className="review-head-q">
          <div className="aside-label">题号</div>
          <div className="qgrid">
            {content.questions.map((item) => (
              <button
                key={item.no}
                className={`qbtn${item.no === question.no ? " active" : ""}`}
                onClick={() => go(item.no)}
                aria-label={questionLabel(item)}
              >
                {gridLabel(item)}
              </button>
            ))}
          </div>
        </div>

        <div className="review-head-actions">
          <ModeSwitch id={id} mode="review" q={question.no} />
          <CacheBadge audio={audio} fatal={fatal} />
          {nextItem && (
            <button
              className="btn"
              onClick={() => onNavigate(`#/p/${nextItem.id}/q/1`)}
              title={`${nextItem.book} · ${nextItem.unit} · ${nextItem.title}`}
            >
              下一条 · {nextItem.title}
            </button>
          )}
        </div>
      </header>

      {notice && <div className={`card notice ${notice.tone}`}>{notice.text}</div>}

      <div className="review">
        <div className="review-main">
          {showQuestionCard && (
            <section className="card question-card">
              <div className="q-kicker">{headLabel}</div>
              {stem ? (
                <p className="q-stem">{stem}</p>
              ) : (
                fallbackText && (
                  <>
                    <p className="q-stem">{fallbackText}</p>
                    <p className="q-note">题面取自识别文本，以印刷原文为准。</p>
                  </>
                )
              )}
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

          {content.sheet && (
            <section className={`card shot-card${showSheet ? "" : " collapsed"}`}>
              <div className="shot-head-row">
                <button
                  className="shot-head"
                  onClick={() => setShowSheet((v) => !v)}
                  aria-expanded={showSheet}
                >
                  <span className="shot-title">题目页（含答案）</span>
                  <span className="shot-toggle">{showSheet ? "收起" : "展开"}</span>
                </button>
              </div>
              {showSheet && (
                <div className="shot-body">
                  <img
                    className="sheet-img"
                    src={new URL(content.sheet.image, document.baseURI).href}
                    alt="练习册题目页，答案已标出"
                  />
                </div>
              )}
            </section>
          )}

          <section className={`card shot-card${showText ? "" : " collapsed"}`}>
            <div className="shot-head-row">
              <button
                className="shot-head"
                onClick={() => setShowText((v) => !v)}
                aria-expanded={showText}
              >
                <span className="shot-title">听力原文</span>
                <span className="shot-toggle">{showText ? "收起" : "展开"}</span>
              </button>
              {showText && shot && (
                <div className="zoom-ctl" role="group" aria-label="原文大小">
                  {[1, 1.5, 2].map((value) => (
                    <button
                      key={value}
                      className={`seg-btn${zoom === value ? " on" : ""}`}
                      onClick={() => {
                        setZoomChosen(true);
                        setZoom(value);
                      }}
                    >
                      {value === 1 ? "适应宽度" : `${value}×`}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {!showText && (
              <div className="blind-note">
                <b>盲听中</b>
                <span>原文已隐藏，学生先听。讲评时点「展开」。</span>
              </div>
            )}

            {showText && (
              <>
                {shot ? (
                  <div className="shot-body" ref={bodyRef}>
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
                  <div className="shot-body text-body">
                    <p className="hint">这条练习没有原文区域。</p>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </div>

      <div className="transport">
        <div className="transport-row">
          <div className="transport-progress">
            <Progress
              value={position}
              max={length}
              onSeek={(t) => seek(range.from + t)}
              label="本段进度"
            />
            <div className="time-row">
              <span>{formatTime(position)}</span>
              <span>{formatTime(length)}</span>
            </div>
          </div>

          <div className="transport-actions">
            <button
              className="btn"
              onClick={() => go(question.no - 1)}
              disabled={question.no <= 1}
            >
              <Icon name="prev" size={20} /> 上一题
            </button>
            <button
              className="btn primary play-main"
              onClick={() => toggle(range.from, range.to)}
              disabled={blocked}
              title={blocked ? blockedWhy : undefined}
            >
              <Icon name={playing ? "pause" : "play"} size={20} />
              {playLabel}
            </button>
            <button className="btn" onClick={playQuestion}>
              <Icon name="replay" size={18} /> 重播
            </button>
            {question.passage?.standalone && (
              <button className={`btn${onPassage ? " on" : ""}`} onClick={playPassage}>
                重听播报段
              </button>
            )}
            <button
              className="btn"
              onClick={() => go(question.no + 1)}
              disabled={question.no >= total}
            >
              下一题 <Icon name="next" size={20} />
            </button>
          </div>
        </div>

        <p className="hint transport-hint">
          播到提示音就停。点题号或按 ← → / 数字键定位，空格开始或暂停。
        </p>
      </div>
    </div>
  );
}
