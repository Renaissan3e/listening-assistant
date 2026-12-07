import { useEffect, useState } from "react";
import { loadIndex } from "./lib/api";
import { LOCAL_ORIGIN, LOCAL_PREP, probeLocal } from "./lib/prepLocal";
import { useToday } from "./lib/today";
import type { Summary } from "./types";
import { LibraryPage } from "./pages/Library";
import { TodayPage } from "./pages/Today";
import { PracticePage } from "./pages/Practice";
import { ReviewPage } from "./pages/Review";
import { PrepPage } from "./pages/Prep";

type Route =
  | { name: "library" }
  | { name: "today" }
  | { name: "prep" }
  | { name: "practice"; id: string }
  | { name: "review"; id: string; q: number };

function parseHash(): Route {
  const raw = window.location.hash.replace(/^#\/?/, "");
  const parts = raw.split("/").filter(Boolean);
  if (parts[0] === "today") return { name: "today" };
  if (parts[0] === "prep") return { name: "prep" };
  if (parts[0] === "p" && parts[1]) {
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
  const [hasPrep, setHasPrep] = useState(false);
  const today = useToday();

  useEffect(() => {
    const onHash = () => {
      setRoute(parseHash());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    loadIndex()
      .then(setItems)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    if (window.location.origin === LOCAL_ORIGIN || window.location.origin === "http://localhost:8780") {
      setHasPrep(true);
    } else {
      void probeLocal().then(setHasPrep);
    }
  }, []);

  const navigate = (hash: string) => {
    if (window.location.hash === hash) return;
    window.location.hash = hash;
  };

  const atLibrary = route.name === "library";
  const atPrep = route.name === "prep";

  function openImport() {
    if (window.location.origin === LOCAL_ORIGIN || window.location.origin === "http://localhost:8780") {
      navigate("#/prep");
      return;
    }
    window.location.href = LOCAL_PREP;
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <button className="brand" onClick={() => navigate("#/")}>
            听力讲评
          </button>

          <nav className="seg" aria-label="主导航">
            <button
              className={`seg-btn${atLibrary || route.name === "today" ? " on" : ""}`}
              onClick={() => navigate("#/")}
            >
              素材库
            </button>
            <button className={`seg-btn${atPrep ? " on" : ""}`} onClick={() => navigate("#/prep")}>
              备课室
            </button>
            {hasPrep && (
              <button className="seg-btn accent" onClick={openImport}>
                素材导入
              </button>
            )}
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
        {route.name === "review" && (
          <ReviewPage id={route.id} q={route.q} onNavigate={navigate} />
        )}
      </main>
    </div>
  );
}
