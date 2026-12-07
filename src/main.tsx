import { StrictMode, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { onCacheNotice, type CacheNotice } from "./lib/audioCache";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// 断网也能上课：service worker 缓存 app shell + content/*.json + source/*.jpg。
// 只在构建产物里注册（开发服务器不注册，免得缓存住正在改的代码）。
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  const swUrl = new URL("sw.js", document.baseURI).href;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(swUrl).catch(() => {
      /* 注册失败就退回老样子：只有音频能离线 */
    });
  });
}

// 音频没能存到本机、断网又没缓存时，屏幕上得有一句实话，不能静默降级。
let currentNotice: CacheNotice | null = null;
const noticeSubs = new Set<() => void>();
const emit = () => noticeSubs.forEach((fn) => fn());

onCacheNotice((notice) => {
  currentNotice = notice;
  emit();
});

const subscribeNotice = (fn: () => void) => {
  noticeSubs.add(fn);
  return () => {
    noticeSubs.delete(fn);
  };
};
const getNotice = () => currentNotice;
const dismissNotice = () => {
  currentNotice = null;
  emit();
};

function CacheNotices() {
  const notice = useSyncExternalStore(subscribeNotice, getNotice);
  if (!notice) return null;
  return (
    <div
      role="alert"
      className={`card notice${notice.tone === "error" ? " error" : ""}`}
      style={{
        position: "fixed",
        top: "78px",
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 60,
        width: "max-content",
        maxWidth: "min(760px, calc(100vw - 32px))",
        marginTop: 0,
        display: "flex",
        alignItems: "center",
        gap: "14px",
        boxShadow: "var(--shadow-lg)",
      }}
    >
      <span>{notice.text}</span>
      <button className="btn ghost icon" onClick={dismissNotice} aria-label="知道了">
        ×
      </button>
    </div>
  );
}

const noticeHost = document.createElement("div");
document.body.appendChild(noticeHost);
createRoot(noticeHost).render(<CacheNotices />);
