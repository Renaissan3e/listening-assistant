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

function ImportPanel() {
  const { job, start } = useJob();
  const [audio, setAudio] = useState<File | null>(null);
  const [image, setImage] = useState<File | null>(null);
  const [book, setBook] = useState(() => localStorage.getItem("prep.book") || "LEW 5B");
  const [unit, setUnit] = useState("CH1");
  const [title, setTitle] = useState("Practice A");
  const [error, setError] = useState<string | null>(null);
  const audioRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    localStorage.setItem("prep.book", book);
  }, [book]);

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
    <div className="prep">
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
          <div className="card notice">导入完成，回到听力库就能看到这条练习。</div>
        )}
      </div>
    </div>
  );
}

function CheckPanel() {
  const { job, start } = useJob();
  const [items, setItems] = useState<PrepItem[]>([]);
  const [current, setCurrent] = useState<PrepItem | null>(null);
  const [text, setText] = useState("");
  const [meta, setMeta] = useState({ segments: 0, pauses: 0 });
  const [saved, setSaved] = useState("");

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
    void refresh();
  }

  async function regen() {
    if (!current) return;
    if (!confirm("用 OCR 结果覆盖当前编辑内容？")) return;
    const result = await regenerate(current.id);
    if (result.ok && result.text) {
      setText(result.text);
      setSaved("已按 OCR 重新生成，记得保存");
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
          <button className="btn" onClick={regen} disabled={!current}>
            重新识别
          </button>
          <button className="btn" onClick={save} disabled={!current}>
            保存
          </button>
          <button
            className="btn primary"
            onClick={() => current && start("/api/reimport", { id: current.id })}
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

function PublishPanel() {
  const { job, start } = useJob();
  return (
    <div className="prep">
      <p>
        把新导入的素材提交到仓库，GitHub Actions 会自动构建发布。国内网络下推送可能要等几十秒。
      </p>
      <div className="prep-actions">
        <button
          className="btn primary"
          onClick={() => start("/api/publish", {})}
          disabled={job?.status === "running"}
        >
          {job?.status === "running" ? "推送中…" : "发布"}
        </button>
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

  useEffect(() => {
    sessionStorage.setItem("prep.waking", waking ? "1" : "0");
  }, [waking]);

  useEffect(() => {
    prepState().then((state) => setAvailable(Boolean(state)));
  }, []);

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

  if (available === false) {
    return (
      <div className="frame frame--page">
        <header className="frame__head">
          <div>
            <h1>素材导入</h1>
            <p>识别原文、按停顿拆段、生成播放数据。</p>
          </div>
        </header>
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
      <header className="frame__head">
        <div>
          <h1>素材导入</h1>
          <p>导入素材、校对原文、发布。</p>
        </div>
      </header>

      <div className="tabs">
        {(
          [
            ["import", "导入"],
            ["check", "校对"],
            ["publish", "发布"],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            className={`tab${tab === key ? " on" : ""}`}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "import" && <ImportPanel />}
      {tab === "check" && <CheckPanel />}
      {tab === "publish" && <PublishPanel />}
    </div>
  );
}
