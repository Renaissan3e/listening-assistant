import { useEffect, useState } from "react";
import { loadIndex } from "./lib/api";
import { useToday } from "./lib/today";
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

  useEffect(() => {
    loadIndex()
      .then(setItems)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const navigate = (hash: string) => {
    if (window.location.hash === hash) return;
    window.location.hash = hash;
  };

  const atLibrary = route.name === "library";
  const atToday = route.name === "today";
  const atPrep = route.name === "prep";

  return (
    <div className="app">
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
            </button>
            <button className={`seg-btn accent${atPrep ? " on" : ""}`} onClick={() => navigate("#/prep")}>
              素材导入
            </button>
          </nav>

          <span className="spacer" />

          {!atLibrary && (
            <button className="btn ghost icon" onClick={() => navigate("#/")} aria-label="返回素材库">
              ←
            </button>
          )}
        </div>
      </header>

      <main>
        {route.name === "library" && (
          <LibraryPage
            items={items}
            error={error}
            today={today.ids}
            onNavigate={navigate}
            onAddToToday={today.add}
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
        {route.name === "prep" && <PrepPage />}
        {route.name === "practice" && <PracticePage id={route.id} onNavigate={navigate} />}
        {route.name === "answers" && <AnswersPage id={route.id} onNavigate={navigate} />}
        {route.name === "review" && (
          <ReviewPage id={route.id} q={route.q} onNavigate={navigate} />
        )}
      </main>
    </div>
  );
}
