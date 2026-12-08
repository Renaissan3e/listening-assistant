import { useEffect, useState } from "react";
import { loadIndex } from "../lib/api";
import { useToday } from "../lib/today";
import type { Summary } from "../types";

/**
 * 「下一条」：今天清单里排在当前练习后面的那一条。
 * 练习 / 答案 / 讲评三页共用，位置固定在贴底操作条的右端。
 */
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

  if (!items) return null;
  const list = today.ids
    .map((each) => items.find((item) => item.id === each))
    .filter((item): item is Summary => Boolean(item));
  const at = list.findIndex((item) => item.id === id);
  return at >= 0 && at + 1 < list.length ? list[at + 1] : null;
}
