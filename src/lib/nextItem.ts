import { useEffect, useState } from "react";
import { audioUrl, loadIndex } from "../lib/api";
import { isCached, warmAudio } from "../lib/audioCache";
import { useToday } from "../lib/today";
import type { Summary } from "../types";

/**
 * 「下一条」：今天清单里排在当前练习后面的那一条。
 * 练习 / 答案 / 讲评三页共用，位置固定在贴底操作条的右端。
 *
 * 顺带预取它的音频：当前这条已经在本机时（网络空着），过几秒就把下一条悄悄下好，
 * 老师讲到下一条时不用再等。当前这条还在下载时不抢带宽，过一会儿再试。
 */
const PREFETCH_DELAY = 5000;
const PREFETCH_RETRY = 15000;
const PREFETCH_TRIES = 3;

export function useNextItem(id: string): Summary | null {
  const [items, setItems] = useState<Summary[] | null>(null);
  const today = useToday();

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

  const list = today.ids
    .map((wanted) => items?.find((item) => item.id === wanted))
    .filter((item): item is Summary => Boolean(item));
  const at = items ? list.findIndex((item) => item.id === id) : -1;
  const current = at >= 0 ? list[at] : null;
  const next = at >= 0 && at + 1 < list.length ? list[at + 1] : null;

  const currentAudio = current?.audio ?? "";
  const nextAudio = next?.audio ?? "";
  const currentLocal = Boolean(current?.local);
  const nextLocal = Boolean(next?.local);

  useEffect(() => {
    if (!nextAudio || nextLocal) return;
    let cancelled = false;
    let timer = 0;
    let tries = 0;

    const tick = async () => {
      if (cancelled) return;
      tries += 1;
      try {
        const currentReady =
          !currentAudio || currentLocal || (await isCached(audioUrl(currentAudio)));
        if (currentReady) {
          const url = audioUrl(nextAudio);
          if (!(await isCached(url))) await warmAudio(url);
          return;
        }
      } catch {
        /* 预取失败不影响上课，打开下一条时会正常下载 */
      }
      if (!cancelled && tries < PREFETCH_TRIES) {
        timer = window.setTimeout(tick, PREFETCH_RETRY);
      }
    };

    timer = window.setTimeout(tick, PREFETCH_DELAY);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [currentAudio, currentLocal, nextAudio, nextLocal]);

  return next;
}
