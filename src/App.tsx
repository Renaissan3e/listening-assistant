import { useCallback, useEffect, useState } from "react";
import { loadIndex } from "./lib/api";
import { useToday } from "./lib/today";
import type { Summary } from "./types";
import { LibraryPage } from "./pages/Library";
import { TodayPage } from "./pages/Today";
import { ReviewPage } from "./pages/Review";

type Route =
  | { name: "library" }
  | { name: "today" }
  | { name: "review"; id: string; q: number };

function parseHash(): Route {
  const raw = window.location.hash.replace(/^#\/?/, "");
  const parts = raw.split("/").filter(Boolean);
  if (parts[0] === "today") return { name: "today" };
  if (parts[0] === "p" && parts[1]) {
    const q = parts[2] === "q" ? Number(parts[3]) : 0;
    // 旧链接（#/p/<id>、#/p/<id>/answers）也直接落到讲评第 1 题。
    return { name: "review", id: parts[1], q: q > 0 ? q : 1 };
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
  const inReview = route.name === "review";

  // 只在换内容时重新挂载（换题号不重挂），用来做过渡动画。
  const pageKey = route.name + ("id" in route ? `:${route.id}` : "");

  // 讲评页统一走浅色纸面（投影 + 印刷页永远是白的），挂在一处就不会再漏。
  const forceLight = inReview;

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
          </nav>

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
        {route.name === "review" && (
          <ReviewPage id={route.id} q={route.q} onNavigate={navigate} />
        )}
      </main>
    </div>
  );
}
