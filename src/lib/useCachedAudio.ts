import { useEffect, useState } from "react";
import { ensureCached } from "./audioCache";

export type AudioState = {
  url: string | null;
  status: "idle" | "loading" | "cached" | "stored" | "online" | "error";
  progress: number;
};

export function useCachedAudio(url: string | null): AudioState {
  const [state, setState] = useState<AudioState>({ url: null, status: "idle", progress: 0 });

  useEffect(() => {
    if (!url) return;
    let alive = true;
    setState({ url: null, status: "loading", progress: 0 });

    ensureCached(url, (p) => {
      if (alive) setState((s) => ({ ...s, progress: p }));
    })
      .then((result) => {
        if (alive) {
          setState({
            url: result.url,
            status: result.fromCache ? "cached" : "stored",
            progress: 1,
          });
        }
      })
      .catch(() => {
        if (alive) setState({ url, status: "online", progress: 0 });
      });

    return () => {
      alive = false;
    };
  }, [url]);

  return state;
}
