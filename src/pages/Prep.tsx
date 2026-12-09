import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Summary } from "../types";
import { formatTime } from "../lib/api";
import {
  deleteLocal,
  loadLocal,
  localSummaries,
  localUsage,
  patchLocalQuestions,
  saveLocal,
} from "../lib/localStore";
import { buildContent } from "../lib/import/build";
import { terminateOcr } from "../lib/import/ocr";
import { baseName, buildId, indexByKey, normKey, parseName, slug } from "../lib/import/names";

type Props = {
  onChanged: () => void;
  onNavigate: (hash: string) => void;
};

type Edits = Record<string, { unit?: string; title?: string }>;

type Pair = {
  key: string;
  audio: File;
  source: File | null;
  answer: File | null;
  unit: string;
  title: string;
  id: string;
  duplicate: boolean;
  /** 这一行「交给生成器的东西」的指纹：改过文件、单元、标题、教材就该重跑。 */
  signature: string;
};

type Job = {
  status: "idle" | "running" | "done" | "error";
  step: string;
  markers?: number;
  pauses?: number;
  warnings?: string[];
  error?: string;
  /** 导入完成时这一行的「输入指纹」；改过文件或单元标题后指纹变了，要重新导入。 */
  signature?: string;
};

const BOOK_KEY = "prep.book";

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function useFiles() {
  const [audio, setAudio] = useState<File[]>([]);
  const [source, setSource] = useState<File[]>([]);
  const [answer, setAnswer] = useState<File[]>([]);
  return { audio, setAudio, source, setSource, answer, setAnswer };
}

function addFiles(current: File[], incoming: File[]): File[] {
  if (incoming.length === 0) return current;
  const map = new Map(current.map((file) => [file.name, file]));
  for (const file of incoming) map.set(file.name, file);
  return [...map.values()];
}

/** 拖放 + 点击选择共用一个区。 */
function DropZone({
  label,
  hint,
  files,
  accept,
  multiple,
  onFiles,
  onClear,
}: {
  label: string;
  hint: string;
  files: File[];
  accept: string;
  multiple: boolean;
  onFiles: (files: File[]) => void;
  onClear: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      className={`dropzone dropzone--wide${files.length ? " on" : ""}${over ? " over" : ""}`}
      onClick={() => input.current?.click()}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        onFiles(Array.from(event.dataTransfer.files));
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") input.current?.click();
      }}
    >
      <b>{label}</b>
      <span>{files.length ? `已选 ${files.length} 个文件` : hint}</span>
      {files.length > 0 && (
        <span className="dropzone-list">
          {files
            .slice(0, 3)
            .map((file) => file.name)
            .join("、")}
          {files.length > 3 ? ` 等 ${files.length} 个` : ""}
        </span>
      )}
      {files.length > 0 && (
        <button
          className="dropzone-clear"
          onClick={(event) => {
            event.stopPropagation();
            onClear();
          }}
          onKeyDown={(event) => event.stopPropagation()}
          title="清空这一类"
        >
          清空
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        hidden
        onChange={(event) => {
          // 先把文件抄出来再清空 input：FileList 会跟着 value="" 一起变空，
          // React 的状态更新是延后的，晚一步读就只剩空列表了。
          const picked = Array.from(event.target.files ?? []);
          event.target.value = "";
          onFiles(picked);
        }}
      />
    </div>
  );
}

/** 整条音频的响度轮廓：点哪就从哪开始（第 1 题起点只能靠听，波形是定位用的）。 */
function Waveform({
  item,
  value,
  onPick,
}: {
  item: Summary;
  value: string;
  onPick: (seconds: number) => void;
}) {
  const duration = Math.max(1, item.duration);
  const current = Math.max(0, Math.min(duration, Number(value) || 0));
  const pick = (event: React.MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const fraction = (event.clientX - rect.left) / Math.max(1, rect.width);
    onPick(Math.round(fraction * duration * 10) / 10);
  };
  const envelope = item.envelope ?? [];
  if (envelope.length === 0) return null;

  return (
    <div
      className="wave"
      onClick={pick}
      role="slider"
      tabIndex={0}
      aria-label="第 1 题起点（点波形选位置）"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(current)}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft") onPick(Math.max(0, current - 1));
        if (event.key === "ArrowRight") onPick(Math.min(duration, current + 1));
      }}
    >
      {envelope.map((level, index) => (
        <span
          key={index}
          className="wave-bar"
          style={{ height: `${Math.max(3, level)}%` }}
        />
      ))}
      {item.firstBeep != null && item.firstBeep < duration && (
        <span
          className="wave-beep"
          style={{ left: `${(item.firstBeep / duration) * 100}%` }}
          title="第 1 题答题留白"
        />
      )}
      <span className="wave-mark" style={{ left: `${(current / duration) * 100}%` }}>
        <span className="wave-mark-time">{formatTime(current)}</span>
      </span>
    </div>
  );
}

function StartEditor({
  item,
  onSaved,
  actions,
}: {
  item: Summary;
  onSaved: () => void;
  actions?: React.ReactNode;
}) {
  const [value, setValue] = useState(String(item.firstFrom ?? 0));
  const [saved, setSaved] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setValue(String(item.firstFrom ?? 0));
    setSaved(false);
    setNow(null);
  }, [item.id, item.firstFrom]);

  // 换一条练习就停掉上一条的试听
  useEffect(
    () => () => {
      audio.current?.pause();
      audio.current = null;
    },
    [item.id],
  );

  const setStart = (next: string | number) => {
    setValue(String(next));
    setSaved(false);
  };

  const save = async () => {
    const seconds = Number(value);
    if (!Number.isFinite(seconds) || seconds < 0) return;
    await patchLocalQuestions(item.id, [
      { no: 1, from: Math.round(seconds * 100) / 100 },
    ]);
    setSaved(true);
    onSaved();
  };

  /**
   * 试听：从当前起点往后播，边播边显示时间。
   * 听到正文开始就点「用当前位置」。
   */
  const preview = async () => {
    if (!audio.current) {
      const content = await loadLocal(item.id);
      if (!content) return;
      const el = new Audio(content.audio);
      el.addEventListener("timeupdate", () => setNow(el.currentTime));
      el.addEventListener("ended", () => setPlaying(false));
      el.addEventListener("pause", () => setPlaying(false));
      audio.current = el;
    }
    const el = audio.current;
    if (playing) {
      el.pause();
      setPlaying(false);
      return;
    }
    el.currentTime = Math.max(0, Number(value) || 0);
    setPlaying(true);
    el.play().catch(() => setPlaying(false));
  };

  const useNow = () => {
    const seconds = now ?? audio.current?.currentTime;
    if (seconds == null) return;
    setStart(Math.round(seconds * 10) / 10);
  };

  return (
    <div className="start-block">
      <Waveform item={item} value={value} onPick={setStart} />
      <div className="start-edit">
        <span>第 1 题起点</span>
        <input
          type="number"
          min={0}
          step={0.1}
          value={value}
          onChange={(event) => setStart(event.target.value)}
        />
        <span>秒</span>
        <button className="btn ghost" onClick={preview} type="button">
          {playing ? "停止" : "试听"}
        </button>
        {now != null && playing && <span className="start-now">{formatTime(now)}</span>}
        {playing && (
          <button className="btn ghost" onClick={useNow} type="button">
            用当前位置
          </button>
        )}
        <button className="btn ghost" onClick={save} disabled={saved} type="button">
          {saved ? "已保存" : "保存"}
        </button>
        {actions && (
          <>
            <span className="spacer" />
            {actions}
          </>
        )}
      </div>
    </div>
  );
}

export function PrepPage({ onChanged, onNavigate }: Props) {
  const { audio, setAudio, source, setSource, answer, setAnswer } = useFiles();
  const [book, setBook] = useState(() => localStorage.getItem(BOOK_KEY) || "LEW 5B");
  const [edits, setEdits] = useState<Edits>({});
  const [jobs, setJobs] = useState<Record<string, Job>>({});
  const [running, setRunning] = useState(false);
  const [local, setLocal] = useState<Summary[]>([]);
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      void terminateOcr();
    };
  }, []);

  useEffect(() => {
    localStorage.setItem(BOOK_KEY, book);
  }, [book]);

  const refreshLocal = useCallback(async () => {
    setLocal(await localSummaries());
    setUsage(await localUsage());
  }, []);

  useEffect(() => {
    void refreshLocal();
  }, [refreshLocal]);

  useEffect(() => {
    if (!confirmDelete) return;
    const timer = window.setTimeout(() => setConfirmDelete(null), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmDelete]);

  const pairs = useMemo<Pair[]>(() => {
    const src = indexByKey(
      source.map((file) => ({ file, name: file.name })),
      "source",
    );
    const ans = indexByKey(
      answer.map((file) => ({ file, name: file.name })),
      "answer",
    );
    const rows = audio
      .map((file) => {
        const base = baseName(file.name);
        const key = normKey(base, "audio");
        const parsed = parseName(base);
        const edit = edits[file.name];
        const unit = edit?.unit ?? parsed?.unit ?? "";
        const title = edit?.title ?? parsed?.title ?? base;
        const rest = parsed?.rest ?? (slug(title) || "x");
        const sourceFile = src.get(key)?.file ?? null;
        const answerFile = ans.get(key)?.file ?? null;
        const signature = [
          book,
          unit,
          title,
          file.name,
          file.size,
          file.lastModified,
          sourceFile?.name ?? "",
          sourceFile?.size ?? "",
          answerFile?.name ?? "",
          answerFile?.size ?? "",
        ].join("|");
        return {
          key: file.name,
          audio: file,
          source: sourceFile,
          answer: answerFile,
          unit,
          title,
          id: buildId(book, unit, rest),
          signature,
        };
      })
      .sort((a, b) => a.audio.name.localeCompare(b.audio.name, "en"));
    const counts = new Map<string, number>();
    for (const row of rows) counts.set(row.id, (counts.get(row.id) ?? 0) + 1);
    return rows.map((row) => ({ ...row, duplicate: (counts.get(row.id) ?? 0) > 1 }));
  }, [audio, source, answer, book, edits]);

  const unmatched = useMemo(() => {
    const keys = new Set(pairs.map((pair) => normKey(baseName(pair.audio.name), "audio")));
    return {
      source: source.filter((file) => !keys.has(normKey(baseName(file.name), "source"))),
      answer: answer.filter((file) => !keys.has(normKey(baseName(file.name), "answer"))),
    };
  }, [pairs, source, answer]);

  const setJob = (key: string, patch: Partial<Job>) =>
    setJobs((current) => ({ ...current, [key]: { ...current[key], step: "", ...patch } }));

  const pending = pairs.filter(
    (pair) =>
      pair.source &&
      jobs[pair.key]?.status !== "running" &&
      jobs[pair.key]?.signature !== pair.signature,
  );

  const runAll = async () => {
    if (running || pending.length === 0) return;
    setRunning(true);
    try {
      for (const pair of pending) {
        if (!alive.current) break;
        if (!pair.source) continue;
        if (pair.duplicate) {
          setJob(pair.key, {
            status: "error",
            error: "这条的 id 和另一条重复，先在表格里改单元 / 标题。",
          });
          continue;
        }
        setJob(pair.key, { status: "running", step: "准备…" });
        try {
          const result = await buildContent(
            {
              id: pair.id,
              book: book.trim() || "未命名教材",
              unit: pair.unit,
              title: pair.title,
              subtitle: "",
            },
            pair.audio,
            pair.source,
            pair.answer,
            (step) => {
              if (alive.current) setJob(pair.key, { step });
            },
          );
          await saveLocal(
            result.content,
            result.files,
            result.warnings.length ? result.warnings.join("；") : undefined,
            result.analysis.envelope,
          );
          if (!alive.current) break;
          setJob(pair.key, {
            status: "done",
            step: "已存入本机",
            markers: result.markers,
            pauses: result.pauses,
            warnings: result.warnings,
            signature: pair.signature,
          });
          onChanged();
          void refreshLocal();
        } catch (err) {
          if (!alive.current) break;
          setJob(pair.key, { status: "error", error: message(err) });
        }
      }
    } finally {
      if (alive.current) setRunning(false);
      void terminateOcr();
    }
  };

  const remove = async (id: string) => {
    setConfirmDelete(null);
    try {
      await deleteLocal(id);
    } finally {
      await refreshLocal();
      onChanged();
    }
  };

  const processable = pairs.filter((pair) => pair.source);
  const doneCount = processable.filter(
    (pair) => jobs[pair.key]?.signature === pair.signature,
  ).length;
  const usageText = usage
    ? `本站占用约 ${(usage.usage / 1024 / 1024).toFixed(0)} MB${
        usage.quota ? ` / 可用 ${(usage.quota / 1024 / 1024 / 1024).toFixed(1)} GB` : ""
      }`
    : "";

  return (
    <div className="frame frame--page">
      <header className="frame__head">
        <div>
          <h1>素材导入</h1>
          <p>
            一次拖进整批：听力音频、原文截图、答案截图。配对、切点、原文裁切都在浏览器里完成，
            音频和截图只存这一台设备，不上传。
          </p>
        </div>
      </header>

      <div className="prep-book">
        <div className="field">
          <label>教材</label>
          <input
            value={book}
            onChange={(event) => setBook(event.target.value)}
            placeholder="例如 LEW 5B"
          />
        </div>
      </div>

      <div className="prep-grid">
        <div className="prep-form">
          <div className="dropzone-row">
            <DropZone
              label="听力音频"
              hint="拖入整批 mp3"
              files={audio}
              accept="audio/*,.mp3,.m4a,.wav"
              multiple
              onFiles={(files) => setAudio((current) => addFiles(current, files))}
              onClear={() => setAudio([])}
            />
            <DropZone
              label="原文截图"
              hint="每条的听力原文页"
              files={source}
              accept="image/*"
              multiple
              onFiles={(files) => setSource((current) => addFiles(current, files))}
              onClear={() => setSource([])}
            />
            <DropZone
              label="答案截图"
              hint="题目页（含答案）"
              files={answer}
              accept="image/*"
              multiple
              onFiles={(files) => setAnswer((current) => addFiles(current, files))}
              onClear={() => setAnswer([])}
            />
          </div>

          {(unmatched.source.length > 0 || unmatched.answer.length > 0) && (
            <div className="notice warn card">
              没配到音频的文件：
              {unmatched.source.length > 0 && (
                <div>原文：{unmatched.source.map((file) => file.name).join("、")}</div>
              )}
              {unmatched.answer.length > 0 && (
                <div>答案：{unmatched.answer.map((file) => file.name).join("、")}</div>
              )}
              <div className="hint">
                文件名里的教材 / 章节 / Practice A 要对得上，例如
                「5B-CH2 A.mp3」配「5B-CH2 A 原文.jpg」。
              </div>
            </div>
          )}

          {pairs.length === 0 ? (
            <div className="card empty">
              <b>还没有拖入文件</b>
              <p>先拖入音频；原文和答案截图按文件名自动配对。</p>
            </div>
          ) : (
            <div className="prep-table-wrap">
              <table className="prep-table">
                <thead>
                  <tr>
                    <th>音频</th>
                    <th>原文</th>
                    <th>答案</th>
                    <th>单元</th>
                    <th>标题</th>
                    <th>状态</th>
                  </tr>
                </thead>
                <tbody>
                  {pairs.map((pair) => {
                    const job = jobs[pair.key];
                    const status = job?.status ?? "idle";
                    return (
                      <tr key={pair.key} className={status === "error" ? "is-bad" : ""}>
                        <td className="cell-name" title={pair.audio.name}>
                          {pair.audio.name}
                        </td>
                        <td>
                          {pair.source ? (
                            <span className="pill ok">已配</span>
                          ) : (
                            <span className="pill bad">缺</span>
                          )}
                        </td>
                        <td>
                          {pair.answer ? (
                            <span className="pill ok">已配</span>
                          ) : (
                            <span className="muted">无</span>
                          )}
                        </td>
                        <td>
                          <input
                            className="cell-input cell-input--unit"
                            value={pair.unit}
                            onChange={(event) =>
                              setEdits((current) => ({
                                ...current,
                                [pair.key]: {
                                  ...current[pair.key],
                                  unit: event.target.value,
                                },
                              }))
                            }
                          />
                        </td>
                        <td>
                          <input
                            className="cell-input"
                            value={pair.title}
                            onChange={(event) =>
                              setEdits((current) => ({
                                ...current,
                                [pair.key]: {
                                  ...current[pair.key],
                                  title: event.target.value,
                                },
                              }))
                            }
                          />
                        </td>
                        <td className="cell-status">
                          {status === "idle" && !pair.source && (
                            <span className="pill bad">缺原文</span>
                          )}
                          {status === "idle" && pair.source && (
                            <span className="muted">待导入</span>
                          )}
                          {status === "running" && (
                            <span className="pill wait">{job?.step || "处理中…"}</span>
                          )}
                          {status === "done" && job?.signature === pair.signature && (
                            <span className="pill ok">
                              {job?.pauses} 题 · {job?.markers} 个标记
                            </span>
                          )}
                          {status === "done" && job?.signature !== pair.signature && (
                            <span className="pill warn">改过设置，待重新导入</span>
                          )}
                          {status === "error" && (
                            <span className="pill bad" title={job?.error}>
                              {job?.error}
                            </span>
                          )}
                          {pair.duplicate && (
                            <div className="cell-note">
                              和另一条同名（{pair.id}），导入会互相覆盖。
                            </div>
                          )}
                          {job?.warnings?.map((warning) => (
                            <div className="cell-note" key={warning}>
                              {warning}
                            </div>
                          ))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="prep-actions">
            <button
              className="btn primary"
              onClick={runAll}
              disabled={running || pending.length === 0}
            >
              {running
                ? `处理中…（已完成 ${doneCount}/${processable.length}）`
                : `开始导入${pending.length ? ` · ${pending.length} 条` : ""}`}
            </button>
            <span className="hint">
              每条大约 5–10 秒（音频分析 + 原文识别）。第一次会先下载识别模型。
            </span>
          </div>
        </div>

        <aside className="card prep-guide">
          <h2 className="book-title">怎么配对</h2>
          <ol>
            <li>三个框分别拖入音频、原文截图、答案截图，可以一次拖一整批。</li>
            <li>同名文件自动配对；表格里可以改单元和标题。</li>
            <li>点「开始导入」，音频留白和原文分段自动切好，存进本机。</li>
            <li>导入后到「素材库」就能看到，去「讲评」试听。</li>
          </ol>
          <p className="hint">
            分段靠原文页印刷的 <code>(beep) (8-second pause)</code>。页上标记和音频留白对不上时，
            这条会用整页原文并标「待核对」，不会切掉正文。
          </p>
          <p className="hint">已有的线上练习不受影响，仍然照常播放。</p>
        </aside>
      </div>

      <section className="local-list">
        <div className="local-head">
          <h2 className="book-title">本机素材</h2>
          <span className="hint">
            {local.length} 条{usageText ? ` · ${usageText}` : ""}
          </span>
        </div>
        {local.length > 0 && (
          <p className="hint local-hint">
            第 1 题前面通常是过场音乐和题目讲解：点波形选正文开始的位置，或「试听」听到正文后点「用当前位置」。
          </p>
        )}

        {local.length === 0 ? (
          <div className="card empty">
            <b>这台设备还没有导入过练习</b>
            <p>导入的音频和截图会留在本机，换设备或清浏览器数据后需要重新导入。</p>
          </div>
        ) : (
          <div className="local-items">
            {[...local]
              .sort(
                (a, b) =>
                  a.book.localeCompare(b.book, "en") ||
                  a.unit.localeCompare(b.unit, "en", { numeric: true }) ||
                  a.title.localeCompare(b.title, "en", { numeric: true }),
              )
              .map((item) => (
                <article className="card local-item" key={item.id}>
                  <div className="local-main">
                    <b>
                      {item.book} {item.unit} · {item.title}
                    </b>
                    <span className="muted">
                      {item.questionCount} 题 · {formatTime(item.duration)}
                    </span>
                    {item.localNote && (
                      <span className="pill warn" title={item.localNote}>
                        待核对
                      </span>
                    )}
                  </div>
                  {item.localNote && <p className="local-note">{item.localNote}</p>}
                  <StartEditor
                    item={item}
                    onSaved={refreshLocal}
                    actions={
                      <>
                        <button className="btn" onClick={() => onNavigate(`#/p/${item.id}/q/1`)}>
                          讲评
                        </button>
                        {confirmDelete === item.id ? (
                          <>
                            <button className="btn bad ghost" onClick={() => remove(item.id)}>
                              确认删除
                            </button>
                            <button className="btn ghost" onClick={() => setConfirmDelete(null)}>
                              取消
                            </button>
                          </>
                        ) : (
                          <button
                            className="btn ghost bad"
                            onClick={() => setConfirmDelete(item.id)}
                          >
                            删除
                          </button>
                        )}
                      </>
                    }
                  />
                </article>
              ))}
          </div>
        )}
      </section>
    </div>
  );
}
