import { useCallback, useEffect, useMemo, useState } from "react";
import type { Summary } from "../types";
import { audioUrl, formatTime, warmContent } from "../lib/api";
import { isCached, warmAudio } from "../lib/audioCache";
import { Icon } from "../components/Icon";

type Props = {
  items: Summary[];
  today: string[];
  onNavigate: (hash: string) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
};

/**
 * 上课顺序单独存一份：清单本身（App 里的 listening.today.v1）只管"有哪几条"，
 * 这里管"谁先讲"。两者合并时以清单为准——清单里没有的丢掉，新加的排到末尾，
 * 所以从素材库增删不会把排好的顺序冲掉。
 */
const ORDER_KEY = "listening.today.order.v1";

function readOrder(): string[] {
  try {
    const raw = localStorage.getItem(ORDER_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

type Download = {
  running: boolean;
  index: number;
  total: number;
  title: string;
  fraction: number;
  failures: string[];
};

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** "27 分 12 秒"——老师排课要的是「这一节够不够」 */
function totalTime(seconds: number): string {
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)} 分 ${total % 60} 秒`;
}

export function TodayPage({ items, today, onNavigate, onRemove, onClear }: Props) {
  const [order, setOrder] = useState<string[]>(readOrder);
  const [cached, setCached] = useState<Record<string, boolean>>({});
  const [download, setDownload] = useState<Download | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const orderedIds = useMemo(() => {
    const inList = new Set(today);
    const kept = order.filter((id) => inList.has(id));
    const added = today.filter((id) => !kept.includes(id));
    return [...kept, ...added];
  }, [order, today]);

  useEffect(() => {
    try {
      localStorage.setItem(ORDER_KEY, JSON.stringify(orderedIds));
    } catch {
      /* 存不下就只在这一次有效 */
    }
  }, [orderedIds]);

  const picked = useMemo(
    () =>
      orderedIds
        .map((id) => items.find((item) => item.id === id))
        .filter((item): item is Summary => Boolean(item)),
    [items, orderedIds],
  );

  const refreshCached = useCallback(async (list: Summary[]) => {
    const entries = await Promise.all(
      list.map(
        async (item) =>
          [item.id, item.local ? true : await isCached(audioUrl(item.audio))] as const,
      ),
    );
    setCached(Object.fromEntries(entries));
  }, []);

  useEffect(() => {
    void refreshCached(picked);
  }, [picked, refreshCached]);

  // 两步确认：触屏上误触率远高于鼠标，而「移出」不可撤销。
  useEffect(() => {
    if (!confirmRemove) return;
    const timer = window.setTimeout(() => setConfirmRemove(null), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmRemove]);

  useEffect(() => {
    if (!confirmClear) return;
    const timer = window.setTimeout(() => setConfirmClear(false), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmClear]);

  const move = (id: string, delta: number) => {
    const index = orderedIds.indexOf(id);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= orderedIds.length) return;
    const next = [...orderedIds];
    [next[index], next[target]] = [next[target], next[index]];
    setOrder(next);
  };

  const downloadAll = async () => {
    const list = picked;
    if (!list.length || download?.running) return;
    setDownload({
      running: true,
      index: 0,
      total: list.length,
      title: list[0].title,
      fraction: 0,
      failures: [],
    });

    const failures: string[] = [];
    // 3 条并发：GitHub Pages 每条要 0.6–1.3 秒才给第一个字节，
    // 串行时这些等待时间全浪费掉了；并发 3 条大约能把整体时间压到 1/3。
    const CONCURRENCY = 3;
    const fractions = new Map<string, number>();
    let done = 0;
    let next = 0;

    const report = (title: string) => {
      const values = [...fractions.values()];
      const fraction = values.length
        ? values.reduce((sum, value) => sum + value, 0) / values.length
        : 0;
      setDownload((s) => (s ? { ...s, index: done, title, fraction } : s));
    };

    const one = async (item: Summary) => {
      fractions.set(item.id, 0);
      report(item.title);
      try {
        if (!item.local) {
          const result = await warmAudio(audioUrl(item.audio), (p) => {
            fractions.set(item.id, p);
            report(item.title);
          });
          if (!result.stored) {
            failures.push(`${item.title}：音频没能存到本机（${result.storeError ?? "未知原因"}）`);
          }
        }
      } catch (err) {
        failures.push(`${item.title}：${message(err)}`);
      }
      try {
        await warmContent(item.id);
      } catch (err) {
        failures.push(`${item.title}：内容或原文截图没能备到本机（${message(err)}）`);
      }
      fractions.delete(item.id);
      done += 1;
      report(item.title);
    };

    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, list.length) }, async () => {
        for (;;) {
          const index = next++;
          if (index >= list.length) return;
          await one(list[index]);
        }
      }),
    );

    await refreshCached(list);
    setDownload({
      running: false,
      index: list.length,
      total: list.length,
      title: "",
      fraction: 0,
      failures,
    });
  };

  const cachedCount = picked.filter((item) => cached[item.id]).length;
  const seconds = picked.reduce((sum, item) => sum + item.duration, 0);
  // 音频统一转成 64 kbps 单声道，1 秒约 8 kB，用时长就能估出还要下多少
  const missing = picked.filter((item) => !cached[item.id] && !item.local);
  const missingMb = Math.round(missing.reduce((sum, item) => sum + (item.duration * 8) / 1024, 0));

  return (
    <div className="frame frame--page">
      <header className="frame__head">
        <div>
          <h1>备课室</h1>
          <p>
            {picked.length
              ? `共 ${picked.length} 条 · 合计 ${totalTime(seconds)} · 已缓存 ${cachedCount}/${picked.length}` +
                (missing.length ? ` · 待下载约 ${missingMb} MB` : "")
              : "把今天要讲的练习排好队，一键开始。"}
          </p>
        </div>
        {picked.length > 0 && (
          <div className="head-actions">
            <button className="btn primary" onClick={() => onNavigate(`#/p/${picked[0].id}`)}>
              开始上课 · {picked[0].title}
            </button>
            <button className="btn" onClick={downloadAll} disabled={download?.running}>
              {download?.running
                ? `预下载中 ${download.index}/${download.total}`
                : "预下载全部音频"}
            </button>
            {confirmClear ? (
              <>
                <button
                  className="btn ghost bad"
                  onClick={() => {
                    setConfirmClear(false);
                    onClear();
                  }}
                >
                  确认清空全部
                </button>
                <button className="btn ghost" onClick={() => setConfirmClear(false)}>
                  取消
                </button>
              </>
            ) : (
              <button
                className="btn ghost"
                onClick={() => setConfirmClear(true)}
                disabled={download?.running}
              >
                清空
              </button>
            )}
          </div>
        )}
      </header>

      {download && (
        <div className={`card notice${download.failures.length ? " error" : ""}`}>
          {download.running ? (
            <>
              正在预下载 {download.total} 条 · 已完成 {download.index} 条 ·{" "}
              {Math.round(download.fraction * 100)}%（3 条同时下载）
            </>
          ) : download.failures.length ? (
            <>
              有 {download.failures.length} 项没能备到本机，其余已就绪：
              <ul>
                {download.failures.map((text, i) => (
                  <li key={i}>{text}</li>
                ))}
              </ul>
            </>
          ) : (
            <>
              已把 {download.total} 条的音频、内容和原文截图都存到本机，断网也能上课。
            </>
          )}
        </div>
      )}

      {picked.length === 0 && (
        <div className="card empty">
          <b>今天还没有排练习</b>
          <p>在素材库里挑几条，点「加入备课室」，它们会按加入的顺序排在这里。</p>
          <button className="btn primary" onClick={() => onNavigate("#/")}>
            去素材库
          </button>
        </div>
      )}

      {picked.length > 0 && (
        <div className="today-list">
          {picked.map((item, i) => (
            <div className="card today-row" key={item.id}>
              <span className="order">{i + 1}</span>
              <div className="today-main">
                <div className="kicker">
                  {item.book} · {item.unit}
                </div>
                <div className="today-title">{item.title}</div>
                <div className="card-meta">
                  <span>{item.questionCount} 题</span>
                  <span>·</span>
                  <span>{formatTime(item.duration)}</span>
                  {cached[item.id] !== undefined && (
                    <span className={`pill${cached[item.id] ? " ok" : ""}`}>
                      {cached[item.id] ? "已缓存" : "未缓存"}
                    </span>
                  )}
                </div>
              </div>
              <div className="row-actions">
                <button
                  className="btn ghost icon"
                  aria-label="上移"
                  disabled={i === 0}
                  onClick={() => move(item.id, -1)}
                >
                  ↑
                </button>
                <button
                  className="btn ghost icon"
                  aria-label="下移"
                  disabled={i === picked.length - 1}
                  onClick={() => move(item.id, 1)}
                >
                  ↓
                </button>
                <button className="btn primary" onClick={() => onNavigate(`#/p/${item.id}`)}>
                  练习
                </button>
                <button className="btn" onClick={() => onNavigate(`#/p/${item.id}/q/1`)}>
                  讲评
                </button>
                {confirmRemove === item.id ? (
                  <>
                    <button
                      className="btn ghost bad"
                      onClick={() => {
                        setConfirmRemove(null);
                        onRemove(item.id);
                      }}
                    >
                      确认移出
                    </button>
                    <button className="btn ghost" onClick={() => setConfirmRemove(null)}>
                      取消
                    </button>
                  </>
                ) : (
                  <button className="btn ghost" onClick={() => setConfirmRemove(item.id)}>
                    <Icon name="close" size={16} /> 移出
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
