import { useEffect, useState } from "react";
import { ensureCached, notifyCache } from "./audioCache";

export type AudioState = {
  url: string | null;
  /**
   * cached  = 本机已有（断网可用）
   * stored  = 这次刚下载，并且确实写进了 IndexedDB
   * session = 下载到了、这次能播，但没能写进本机（配额满 / 隐私模式）
   * online  = 下载失败，退回在线播放
   * error   = 断网且本机没有缓存，播不了
   */
  status: "idle" | "loading" | "cached" | "stored" | "session" | "online" | "error";
  progress: number;
  /** 出问题时的说明；一切正常为 null。 */
  problem?: string | null;
};

export function useCachedAudio(url: string | null): AudioState {
  const [state, setState] = useState<AudioState>({ url: null, status: "idle", progress: 0 });

  useEffect(() => {
    if (!url) return;
    let alive = true;
    setState({ url: null, status: "loading", progress: 0, problem: null });

    ensureCached(url, (p) => {
      if (alive) setState((s) => ({ ...s, progress: p }));
    })
      .then((result) => {
        if (!alive) return;
        if (result.fromCache) {
          setState({ url: result.url, status: "cached", progress: 1, problem: null });
          return;
        }
        if (result.stored) {
          setState({ url: result.url, status: "stored", progress: 1, problem: null });
          return;
        }
        const text = `音频没能存到本机（${result.storeError ?? "未知原因"}）：这次上课还能播，下次打开要重新下载。`;
        setState({ url: result.url, status: "session", progress: 1, problem: text });
        notifyCache({ tone: "warn", text });
      })
      .catch((err: unknown) => {
        if (!alive) return;
        const reason = err instanceof Error ? err.message : String(err);
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          const text = "当前断网，而且这条音频没有缓存到本机，无法播放。";
          setState({ url: null, status: "error", progress: 0, problem: text });
          notifyCache({ tone: "error", text });
          return;
        }
        const text = `音频没有缓存成功（${reason}），已改为在线播放。`;
        setState({ url, status: "online", progress: 0, problem: text });
        notifyCache({ tone: "warn", text });
      });

    return () => {
      alive = false;
    };
  }, [url]);

  return state;
}
