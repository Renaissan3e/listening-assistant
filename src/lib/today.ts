import { useCallback, useEffect, useState } from "react";

const KEY = "listening.today.v1";
const ORDER_KEY = "listening.today.order.v1";

export function readTodayOrder(): string[] {
  try {
    const raw = localStorage.getItem(ORDER_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function writeTodayOrder(ids: string[]) {
  try {
    localStorage.setItem(ORDER_KEY, JSON.stringify(ids));
  } catch {
    /* ignore quota errors */
  }
}

/** 合并备课室清单和上课顺序：清单为准，排好的顺序保留，新加的排末尾。 */
export function orderTodayIds(today: string[], order: string[]): string[] {
  const inList = new Set(today);
  const kept = order.filter((id) => inList.has(id));
  const added = today.filter((id) => !kept.includes(id));
  return [...kept, ...added];
}

function read(): string[] {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function useToday() {
  const [ids, setIds] = useState<string[]>(read);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(ids));
    } catch {
      /* ignore quota errors */
    }
  }, [ids]);

  const add = useCallback((id: string) => {
    setIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }, []);

  const remove = useCallback((id: string) => {
    setIds((prev) => prev.filter((x) => x !== id));
  }, []);

  const clear = useCallback(() => setIds([]), []);

  return { ids, add, remove, clear, has: (id: string) => ids.includes(id) };
}
