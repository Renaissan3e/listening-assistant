import { useEffect, useRef, useState } from "react";
import { LAUNCHER_CMD, LOCAL_PREP, SERVE_CMD, launchLocal, probeLocal } from "../lib/prepLocal";

type Props = {
  open: boolean;
  onClose: () => void;
};

export function PrepGate({ open, onClose }: Props) {
  const [phase, setPhase] = useState<"idle" | "launching" | "failed">("idle");
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (!open) {
      setPhase("idle");
      if (timer.current) window.clearInterval(timer.current);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (timer.current) window.clearInterval(timer.current);
    };
  }, []);

  async function start() {
    setPhase("launching");
    launchLocal();
    const startedAt = Date.now();
    if (timer.current) window.clearInterval(timer.current);
    timer.current = window.setInterval(async () => {
      const up = await probeLocal(1200);
      if (up) {
        window.clearInterval(timer.current!);
        timer.current = null;
        window.location.href = LOCAL_PREP;
        return;
      }
      if (Date.now() - startedAt > 25000) {
        window.clearInterval(timer.current!);
        timer.current = null;
        setPhase("failed");
      }
    }, 1500);
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      window.setTimeout(() => setCopied(null), 1500);
    } catch {
      setCopied(null);
    }
  }

  if (!open) return null;

  return (
    <div className="gate" role="dialog" aria-modal="true">
      <div className="gate-card">
        <div className="gate-head">
          <b>素材导入需要本机服务</b>
          <button className="btn ghost icon" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </div>

        <p className="sub">
          识别原文和逐词对齐要在本机跑（OCR + whisper），线上站只负责播放。
          第一次用需要装一个启动器，之后每次点「启动本机服务」即可。
        </p>

        <ol className="gate-steps">
          <li>
            <div className="gate-line">
              <span>首次安装启动器</span>
              <button className="btn" onClick={() => copy(LAUNCHER_CMD)}>
                {copied === LAUNCHER_CMD ? "已复制" : "复制"}
              </button>
            </div>
            <code>{LAUNCHER_CMD}</code>
          </li>
          <li>
            <div className="gate-line">
              <span>或者手动启动服务</span>
              <button className="btn" onClick={() => copy(SERVE_CMD)}>
                {copied === SERVE_CMD ? "已复制" : "复制"}
              </button>
            </div>
            <code>{SERVE_CMD}</code>
          </li>
        </ol>

        {phase === "failed" && (
          <div className="notice error card">
            没等到本机服务。可能是启动器还没安装、或者项目目录移动过（重新运行一次安装命令即可）。
          </div>
        )}

        <div className="gate-actions">
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button className="btn primary" onClick={start} disabled={phase === "launching"}>
            {phase === "launching" ? "正在启动…" : "启动本机服务"}
          </button>
        </div>
      </div>
    </div>
  );
}
