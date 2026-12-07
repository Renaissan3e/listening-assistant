import { useEffect, useState } from "react";
import type { Content } from "../types";
import { loadContent } from "./api";

export function useContent(id: string | null) {
  const [content, setContent] = useState<Content | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    setContent(null);
    setError(null);
    loadContent(id)
      .then((c) => {
        if (alive) setContent(c);
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      alive = false;
    };
  }, [id]);

  return { content, error };
}
