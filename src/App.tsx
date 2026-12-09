import { useCallback, useEffect, useState } from "react";
import { loadIndex } from "./lib/api";
import { useToday } from "./lib/today";
import { ModeSwitch } from "./components/ModeSwitch";
import type { Summary } from "./types";
import { LibraryPage } from "./pages/Library";
import { TodayPage } from "./pages/Today";
import { PracticePage } from "./pages/Practice";
import { ReviewPage } from "./pages/Review";
import { AnswersPage } from "./pages/Answers";
import { PrepPage } from "./pages/Prep";

type Route =
  | { name: "library" }
  | { name: "today" }
  | { name: "prep" }
  | { name: "practice"; id: string }
  | { name: "answers"; id: string }
  | { name: "review"; id: string; q: number };

function parseHash(): Route {
  const raw = window.location.hash.replace(/^#\/?/, "");
  const parts = raw.split("/").filter(Boolean);
  if (parts[0] === "today") return { name: "today" };
  if (parts[0] === "prep") return { name: "prep" };
  if (parts[0] === "p" && parts[1]) {
    if (parts[2] === "answers") return { name: "answers", id: parts[1] };
    const q = parts[2] === "q" ? Number(parts[3]) : 0;
    if (q > 0) return { name: "review", id: parts[1], q };
    return { name: "practice", id: parts[1] };
  }
  return { name: "library" };
}

export default function App() {
  const [route, setRoute] = useState<Route>(parseHash);
  const [items, setItems] = useState<Summary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const today = useToday();

  useEffect(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    window.scrollTo(0, 0);
    const frame = requestAnimationFrame(() => window.scrollTo(0, 0));
    return () => cancelAnimationFrame(frame);
  }, [route]);

  useEffect(() => {
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    const onHash = () => {
      setRoute(parseHash());
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const load = useCallback(() => {
    setError(null);
    loadIndex()
      .then(setItems)
      .catch((e: unknown) => {
        setItems(null);
        setError(e instanceof Error ? e.message : String(e));
      });
  }, []);

  useEffect(load, [load]);

  const navigate = (hash: string) => {
    if (window.location.hash === hash) return;
    window.location.hash = hash;
  };

  const atLibrary = route.name === "library";
  const atToday = route.name === "today";
  const atPrep = route.name === "prep";

  // 练习 / 答案 / 讲评 是同一条内容的三个模式：开关放在顶栏里，
  // 三个页面都在同一个位置，切来切去不会跳。
  const mode =
    route.name === "practice" || route.name === "answers" || route.name === "review"
      ? { id: (route as { id: string }).id, mode: route.name, q: route.name === "review" ? route.q : 1 }
      : null;

  // 只在换内容时重新挂载（换题号不重挂），用来做过渡动画。
  const pageKey = route.name + ("id" in route ? `:${route.id}` : "");

  // 课堂三页统一走浅色纸面（投影 + 印刷页永远是白的），挂在一处就不会再漏。
  const forceLight = mode !== null;

  return (
    <div className={`app${forceLight ? " force-light" : ""}`}>
      <header className="topbar">
        <div className="topbar-inner">
          <button className="brand" onClick={() => navigate("#/")}>
            听力助手
          </button>

          <nav className="seg" aria-label="主导航">
            <button
              className={`seg-btn${atLibrary ? " on" : ""}`}
              onClick={() => navigate("#/")}
            >
              素材库
            </button>
            <button className={`seg-btn${atToday ? " on" : ""}`} onClick={() => navigate("#/today")}>
              备课室
              {today.ids.length > 0 && <span className="count">{today.ids.length}</span>}
            </button>
            <button className={`seg-btn accent${atPrep ? " on" : ""}`} onClick={() => navigate("#/prep")}>
              素材导入
            </button>
          </nav>

          {mode && (
            <>
              <span className="topbar-div" aria-hidden="true" />
              <ModeSwitch id={mode.id} mode={mode.mode} q={mode.q} />
            </>
          )}

          <span className="spacer" />
        </div>
      </header>

      <main className="page-enter" key={pageKey}>
        {route.name === "library" && (
          <LibraryPage
            items={items}
            error={error}
            today={today.ids}
            onNavigate={navigate}
            onAddToToday={today.add}
            onReload={load}
          />
        )}
        {route.name === "today" && (
          <TodayPage
            items={items ?? []}
            today={today.ids}
            onNavigate={navigate}
            onRemove={today.remove}
            onClear={today.clear}
          />
        )}
        {route.name === "prep" && <PrepPage onChanged={load} onNavigate={navigate} />}
        {route.name === "practice" && <PracticePage id={route.id} onNavigate={navigate} />}
        {route.name === "answers" && <AnswersPage id={route.id} onNavigate={navigate} />}
        {route.name === "review" && (
          <ReviewPage id={route.id} q={route.q} onNavigate={navigate} />
        )}
      </main>
    </div>
  );
}
