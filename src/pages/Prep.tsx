import { useCallback, useEffect, useRef, useState } from "react";
import { launchLocal, probeLocal, LOCAL_PREP } from "../lib/prepLocal";
import {
  fileToBase64,
  jobStatus,
  loadDraft,
  parseName,
  prepState,
  regenerate,
  saveDraft,
  startJob,
  type Job,
  type PrepItem,
} from "../lib/prep";

type Tab = "import" | "check" | "publish";

/** 这台机器上还没发布的条目：导入 / 校对 / 重新导入都会记一笔，发布成功后清空。 */
const PENDING_KEY = "prep.pending.v1";

function readPending(): string[] {
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function useJob() {
  const [job, setJob] = useState<Job | null>(null);

  useEffect(() => {
    if (!job || job.status !== "running") return;
    const timer = setInterval(async () => {
      try {
        setJob(await jobStatus(job.id));
      } catch {
        /* keep the last state */
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [job]);

  const start = useCallback(async (path: string, body: unknown) => {
    const { job: id } = await startJob(path, body);
    setJob({ id, status: "running", log: ["开始…"] });
  }, []);

  return { job, start };
}

function JobLog({ job }: { job: Job | null }) {
  if (!job) return null;
  return (
    <div className="log">
      {job.log.map((line, i) => (
        <div key={i}>{line}</div>
      ))}
      {job.status === "running" && <div className="muted">…</div>}
    </div>
  );
}

function ImportPanel({ onTouched }: { onTouched: (id: string) => void }) {
  const { job, start } = useJob();
  const [audio, setAudio] = useState<File | null>(null);
  const [image, setImage] = useState<File | null>(null);
  const [book, setBook] = useState(() => localStorage.getItem("prep.book") || "LEW 5B");
  const [unit, setUnit] = useState("CH1");
  const [title, setTitle] = useState("Practice A");
  const [error, setError] = useState<string | null>(null);
  const audioRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLInputElement>(null);
  const touched = useRef<string | null>(null);

  useEffect(() => {
    localStorage.setItem("prep.book", book);
  }, [book]);

  // 一条导入跑完就把内容 id 记进待发布清单（只在这台机器上有意义）
  useEffect(() => {
    if (job?.status === "done" && job.contentId && touched.current !== job.contentId) {
      touched.current = job.contentId;
      onTouched(job.contentId);
    }
  }, [job, onTouched]);

  function pickAudio(file: File | null) {
    setAudio(file);
    if (!file) return;
    const parsed = parseName(file.name.replace(/\.[^.]+$/, ""));
    if (parsed) {
      setUnit(parsed.unit);
      setTitle(parsed.title);
    }
  }

  async function run() {
    setError(null);
    if (!audio || !image) {
      setError("音频和原文截图都要选");
      return;
    }
    try {
      const [a, i] = await Promise.all([fileToBase64(audio), fileToBase64(image)]);
      await start("/api/import", {
        meta: { book, unit, title },
        audio: a,
        audioExt: ".mp3",
        image: i,
        imageExt: image.name.match(/\.[^.]+$/)?.[0] || ".jpg",
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="prep-grid">
      <div className="prep-form">
        <div className="field">
          <label>音频</label>
          <button className={`dropzone${audio ? " on" : ""}`} onClick={() => audioRef.current?.click()}>
            {audio ? audio.name : "选择 mp3"}
          </button>
          <input
            ref={audioRef}
            type="file"
            accept="audio/*"
            hidden
            onChange={(e) => pickAudio(e.target.files?.[0] ?? null)}
          />
        </div>

        <div className="field">
          <label>原文截图</label>
          <button className={`dropzone${image ? " on" : ""}`} onClick={() => imageRef.current?.click()}>
            {image ? image.name : "选择 jpg / png"}
          </button>
          <input
            ref={imageRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => setImage(e.target.files?.[0] ?? null)}
          />
        </div>

        <div className="prep-row">
          <div className="field">
            <label>教材</label>
            <input value={book} onChange={(e) => setBook(e.target.value)} />
          </div>
          <div className="field">
            <label>单元</label>
            <input value={unit} onChange={(e) => setUnit(e.target.value)} />
          </div>
          <div className="field">
            <label>标题</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
        </div>

        {error && <div className="notice error card">{error}</div>}

        <div className="prep-actions">
          <button className="btn primary" onClick={run} disabled={job?.status === "running"}>
            {job?.status === "running" ? "处理中…" : "开始导入"}
          </button>
          <span className="hint">识别 + 对齐大约 3–5 分钟，别关这个页面。</span>
        </div>

        <JobLog job={job} />
        {job?.status === "done" && (
          <div className="card notice">导入完成，回到素材库就能看到这条练习。</div>
        )}
      </div>

      <aside className="card prep-guide">
        <h2 className="book-title">导入流程</h2>
        <ol>
          <li>选这条练习的 mp3</li>
          <li>选它的原文截图（整页，包含题目）</li>
          <li>核对教材 / 单元 / 标题——它们决定素材库里的分组</li>
          <li>点「开始导入」，等 3–5 分钟</li>
        </ol>
        <span className="pill ok">本机服务已连接 · 8780</span>
        <p className="hint">音频与截图都只在本机处理，不上传。</p>
      </aside>
    </div>
  );
}

function CheckPanel({ onTouched }: { onTouched: (id: string) => void }) {
  const { job, start } = useJob();
  const [items, setItems] = useState<PrepItem[]>([]);
  const [current, setCurrent] = useState<PrepItem | null>(null);
  const [text, setText] = useState("");
  const [meta, setMeta] = useState({ segments: 0, pauses: 0 });
  const [saved, setSaved] = useState("");
  const [confirmRegen, setConfirmRegen] = useState(false);

  const refresh = useCallback(async () => {
    const state = await prepState();
    setItems(state?.items ?? []);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function open(item: PrepItem) {
    setCurrent(item);
    setSaved("");
    const draft = await loadDraft(item.id);
    setText(draft.text);
    setMeta({ segments: draft.segments, pauses: draft.pauses });
  }

  async function save() {
    if (!current) return;
    const result = await saveDraft(current.id, text);
    setMeta((m) => ({ ...m, segments: result.segments }));
    setSaved("已保存");
    onTouched(current.id);
    void refresh();
  }

  async function regen() {
    if (!current) return;
    setConfirmRegen(false);
    const result = await regenerate(current.id);
    if (result.ok && result.text) {
      setText(result.text);
      setSaved("已按 OCR 重新生成，记得保存");
      onTouched(current.id);
    } else {
      setSaved(result.error || "重新识别失败");
    }
  }

  return (
    <div className="prep-check">
      <aside className="check-list">
        {items.map((item) => (
          <button
            key={item.id}
            className={`check-item${current?.id === item.id ? " on" : ""}`}
            onClick={() => open(item)}
          >
            <span>{item.title}</span>
            <span className="muted">
              {item.book} {item.unit} · {item.questionCount} 题
            </span>
          </button>
        ))}
      </aside>

      <div className="check-editor">
        <div className="row">
          <b>{current ? `${current.book} ${current.unit} ${current.title}` : "选一条练习"}</b>
          {current && (
            <span className={`pill${meta.segments === meta.pauses ? " ok" : " bad"}`}>
              {meta.segments} 段 / {meta.pauses} 个停顿
            </span>
          )}
          <span className="spacer" />
          {confirmRegen ? (
            <>
              <button className="btn bad ghost" onClick={regen}>
                确认重新识别
              </button>
              <button className="btn ghost" onClick={() => setConfirmRegen(false)}>
                取消
              </button>
            </>
          ) : (
            <button className="btn" onClick={() => setConfirmRegen(true)} disabled={!current}>
              重新识别
            </button>
          )}
          <button className="btn" onClick={save} disabled={!current}>
            保存
          </button>
          <button
            className="btn primary"
            onClick={() =>
              current &&
              start("/api/reimport", { id: current.id }).then(() => onTouched(current.id))
            }
            disabled={!current || job?.status === "running"}
          >
            重新导入
          </button>
        </div>

        <p className="hint">
          每个 <code>[segment n]</code> 对应一次答题停顿；<code>说话人: 正文</code> 会显示在左边。
        </p>
        <textarea
          className="editor"
          value={text}
          spellCheck={false}
          onChange={(e) => setText(e.target.value)}
          placeholder="选一条练习开始编辑"
        />
        {saved && <div className="hint">{saved}</div>}
        <JobLog job={job} />
      </div>
    </div>
  );
}

function PublishPanel({
  items,
  pending,
  onPublished,
}: {
  items: PrepItem[];
  pending: string[];
  onPublished: () => void;
}) {
  const { job, start } = useJob();
  const [confirm, setConfirm] = useState(false);
  const list = pending
    .map((id) => items.find((item) => item.id === id))
    .filter((item): item is PrepItem => Boolean(item));
  const count = pending.length;
  const running = job?.status === "running";

  useEffect(() => {
    if (job?.status === "done") onPublished();
  }, [job, onPublished]);

  useEffect(() => {
    if (!confirm) return;
    const timer = window.setTimeout(() => setConfirm(false), 4000);
    return () => window.clearTimeout(timer);
  }, [confirm]);

  return (
    <div className="card publish">
      <h2 className="book-title">发布到线上</h2>
      <p>
        {count > 0
          ? `发布会把上面列出的 ${count} 条新素材（音频 mp3、内容 JSON、原文截图），以及仓库里其它未提交的改动，一起提交到仓库的 `
          : "发布会把本机上尚未提交的改动（音频 mp3、内容 JSON、原文截图、校对稿）提交到仓库的 "}
        <code>main</code> 分支，GitHub Actions 约 2 分钟构建后线上生效。
        线上站点是公开的，教材音频可以被任何人下载。
      </p>

      {count > 0 ? (
        <ul className="publish-list">
          {list.map((item) => (
            <li key={item.id}>
              <span className="muted">
                {item.book} · {item.unit}
              </span>
              {item.title}
            </li>
          ))}
          {list.length < count && (
            <li className="muted">另外 {count - list.length} 条已经不在素材库里，但仍会一并提交。</li>
          )}
        </ul>
      ) : (
        <p className="hint">
          自上次发布以来，这台机器上没有新的导入或校对改动。仍然可以点发布，它会提交仓库里所有未提交的改动。
        </p>
      )}

      <div className="prep-actions">
        {confirm ? (
          <>
            <button
              className="btn primary"
              onClick={() => {
                setConfirm(false);
                void start("/api/publish", {});
              }}
              disabled={running}
            >
              确认发布{count > 0 ? ` ${count} 条` : ""}到线上
            </button>
            <button className="btn ghost" onClick={() => setConfirm(false)}>
              取消
            </button>
          </>
        ) : (
          <button className="btn primary" onClick={() => setConfirm(true)} disabled={running}>
            {running ? "推送中…" : "发布"}
          </button>
        )}
        <span className="hint">国内网络下推送可能要等几十秒。</span>
      </div>
      <JobLog job={job} />
    </div>
  );
}

export function PrepPage() {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>("import");
  const [waking, setWaking] = useState(() => sessionStorage.getItem("prep.waking") === "1");
  const [wakeFailed, setWakeFailed] = useState(false);
  const [items, setItems] = useState<PrepItem[]>([]);
  const [pending, setPending] = useState<string[]>(readPending);

  useEffect(() => {
    sessionStorage.setItem("prep.waking", waking ? "1" : "0");
  }, [waking]);

  useEffect(() => {
    prepState().then((state) => {
      setAvailable(Boolean(state));
      setItems(state?.items ?? []);
    });
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
    } catch {
      /* 存不下就只在这一次有效 */
    }
  }, [pending]);

  const touch = useCallback((id: string) => {
    setPending((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }, []);

  const published = useCallback(() => setPending([]), []);

  useEffect(() => {
    if (!waking) return;
    if (available === true) {
      setWaking(false);
      return;
    }
    if (available !== false) return;
    const startedAt = Date.now();
    const timer = setInterval(async () => {
      if (await probeLocal(1200)) {
        clearInterval(timer);
        setWaking(false);
        window.location.reload();
        return;
      }
      if (Date.now() - startedAt > 25000) {
        clearInterval(timer);
        setWaking(false);
        setWakeFailed(true);
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [waking, available]);

  function wake() {
    setWakeFailed(false);
    setWaking(true);
    launchLocal();
  }

  const head = (
    <header className="frame__head">
      <div>
        <h1>素材导入</h1>
        <p>识别原文、按停顿拆段、生成播放数据。</p>
      </div>
    </header>
  );

  if (available === null) {
    return (
      <div className="frame frame--page">
        {head}
        <div className="skeleton-form">
          <div className="skeleton" style={{ height: "64px" }} />
          <div className="skeleton" style={{ height: "64px" }} />
          <div className="skeleton" style={{ height: "44px" }} />
          <div className="skeleton" style={{ height: "44px", width: "180px" }} />
        </div>
      </div>
    );
  }

  if (available === false) {
    return (
      <div className="frame frame--page">
        {head}
        <div className="card wake-card">
          <b>本机服务没有运行</b>
          <p>
            导入要用本机的 OCR 和对齐程序。点下面的按钮启动；成功后这个页面会自动刷新，
            直接进到导入界面。
          </p>
          <div className="prep-actions">
            <button className="btn primary" onClick={wake} disabled={waking}>
              {waking ? "正在启动…" : "启动本机服务"}
            </button>
            <a className="btn" href={LOCAL_PREP}>
              已经启动了，进入导入
            </a>
          </div>
          <p className="hint">
            第一次点「启动本机服务」时，浏览器会问是否打开「Listening Assistant Import」，点允许。
            如果本机服务已经在跑，直接点右边那个按钮。
          </p>
          {waking && <p className="hint">正在等端口 8780 响应…</p>}
          {wakeFailed && (
            <div className="notice error card">
              没等到服务。可能是启动器还没装：在本项目里运行一次
              <code> python tools/install_launcher.py</code>，或直接
              <code> python tools/serve.py</code>，然后刷新本页。
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="frame frame--page">
      {head}

      <div className="seg-tabs" role="tablist" aria-label="导入步骤">
        {(
          [
            ["import", "导入"],
            ["check", "校对"],
            ["publish", "发布"],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            className={`seg-btn seg-btn--tab${tab === key ? " on" : ""}`}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "import" && <ImportPanel onTouched={touch} />}
      {tab === "check" && <CheckPanel onTouched={touch} />}
      {tab === "publish" && <PublishPanel items={items} pending={pending} onPublished={published} />}
    </div>
  );
}
