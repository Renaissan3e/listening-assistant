import { useEffect, useState } from "react";
import { audioUrl, loadIndex } from "../lib/api";
import { isCached, warmAudio } from "../lib/audioCache";
import { orderTodayIds, readTodayOrder, useToday } from "../lib/today";
import type { Summary } from "../types";

/**
 * 「下一条」：优先今天清单（按备课室排好的顺序）里当前练习后面的那一条；
 * 当前这条不在清单里、或已经是清单最后一条时，退回素材库索引里的下一条。
 * 这样从素材库直接点「讲评」时，底部也能继续切到下一套练习。
 * 讲评页用，位置固定在贴底操作条的右端。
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

  const orderedIds = orderTodayIds(today.ids, readTodayOrder());
  const list = orderedIds
    .map((wanted) => items?.find((item) => item.id === wanted))
    .filter((item): item is Summary => Boolean(item));
  const at = items ? list.findIndex((item) => item.id === id) : -1;
  const indexAt = items ? items.findIndex((item) => item.id === id) : -1;
  const next =
    at >= 0 && at + 1 < list.length
      ? list[at + 1]
      : indexAt >= 0 && indexAt + 1 < (items?.length ?? 0)
        ? items![indexAt + 1]
        : null;
  const current = at >= 0 ? list[at] : null;

  const currentAudio = current?.audio ?? "";
  const nextAudio = next?.audio ?? "";

  useEffect(() => {
    if (!nextAudio) return;
    let cancelled = false;
    let timer = 0;
    let tries = 0;

    const tick = async () => {
      if (cancelled) return;
      tries += 1;
      try {
        const currentReady = !currentAudio || (await isCached(audioUrl(currentAudio)));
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
  }, [currentAudio, nextAudio]);

  return next;
}
