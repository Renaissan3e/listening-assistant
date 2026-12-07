/**
 * 听力讲评 service worker：教室断网后还能打开页面、切到打开过的练习。
 *
 * 管：app shell（index.html + assets）、content/*.json、source/*.jpg。
 * 不管：audio/*.mp3 —— 整条音频由 src/lib/audioCache.ts 存进 IndexedDB，
 *       这里再存一份会翻倍占空间，而且 mp3 播放走的是 206 range 请求。
 *       /api/* —— 本机备课服务（导入 / 校对 / 发布），永远走网络。
 *
 * 策略：网络优先（3 秒超时）后回落缓存；带 hash 的构建产物缓存优先。
 * DATA 这个缓存名必须和 src/lib/api.ts 里的 CONTENT_CACHE 一致：
 * 页面在 service worker 接管之前读到的 JSON 由 api.ts 写进同一个桶。
 *
 * 改内容 JSON（切点、beep、题干、裁切框……）之后要把 DATA_VERSION 提一级，
 * 否则断网的机器会继续用旧桶里的 JSON。activate 会把旧桶删掉。
 */

const VERSION = "v1";
const DATA_VERSION = "v4";
const SHELL = `listening-shell-${VERSION}`;
const DATA = `listening-data-${DATA_VERSION}`;
const KEEP = new Set([SHELL, DATA]);
const NET_TIMEOUT = 3000;

const SCOPE = self.registration.scope;
const INDEX = new URL("index.html", SCOPE).href;

const isAudio = (url) => url.pathname.includes("/audio/");
const isApi = (url) => /\/api\//.test(url.pathname);
const isData = (url) =>
  /\/content\/[^/]+\.json$/.test(url.pathname) || url.pathname.includes("/source/");
const isShell = (url) =>
  url.pathname.includes("/assets/") ||
  /\.(?:js|css|svg|webmanifest|ico|png|woff2?)$/.test(url.pathname);

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/** 网络优先：超时或断网就用缓存；成功时顺手刷新缓存。 */
async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const res = await withTimeout(fetch(request), NET_TIMEOUT);
    if (res && res.ok) {
      cache.put(request, res.clone()).catch(() => {});
      return res;
    }
    if (res) return res;
  } catch {
    /* 断网 / 超时：落到缓存 */
  }
  const hit = await cache.match(request);
  if (hit) return hit;
  const loose = await cache.match(request, { ignoreSearch: true });
  if (loose) return loose;
  return offlineResponse();
}

/** 没缓存又断网：带一个标记头，让页面能说出"断网且没缓存"，而不是报一个 504。 */
function offlineResponse() {
  return new Response("离线，且本机没有缓存过这个文件。", {
    status: 504,
    headers: { "Content-Type": "text/plain; charset=utf-8", "X-La-Offline": "1" },
  });
}

/** 缓存优先：构建产物带 hash，不会变；manifest / 图标偶尔会变，所以后台刷新。 */
async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) {
    fetch(request)
      .then((res) => {
        if (res && res.ok) cache.put(request, res.clone());
      })
      .catch(() => {});
    return hit;
  }
  const res = await fetch(request);
  if (res && res.ok) cache.put(request, res.clone()).catch(() => {});
  return res;
}

/** 页面导航：任何路径都回 index.html（hash 路由，服务器不认路径）。 */
async function navigation(request) {
  const cache = await caches.open(SHELL);
  try {
    const res = await withTimeout(fetch(request), NET_TIMEOUT);
    if (res && res.ok) {
      cache.put(INDEX, res.clone()).catch(() => {});
      return res;
    }
    if (res) return res;
  } catch {
    /* 断网：用缓存里的 index.html */
  }
  const hit = (await cache.match(INDEX)) || (await cache.match(SCOPE));
  if (hit) return hit;
  return offlineResponse();
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      // 第一次访问时页面还没被接管，index.html 和 assets 不会经过 fetch 处理器，
      // 所以安装时自己把 shell 抓一遍，断网刷新才不会白屏。
      try {
        const cache = await caches.open(SHELL);
        const res = await fetch(INDEX, { cache: "no-cache" });
        if (res.ok) {
          await cache.put(INDEX, res.clone());
          const html = await res.text();
          const urls = new Set();
          for (const m of html.matchAll(/(?:src|href)\s*=\s*"([^"]+)"/g)) {
            const url = new URL(m[1], INDEX);
            if (url.origin === self.location.origin && url.href !== INDEX) urls.add(url.href);
          }
          await Promise.all(
            [...urls].map(async (url) => {
              try {
                const asset = await fetch(url, { cache: "no-cache" });
                if (asset.ok) await cache.put(url, asset);
              } catch {
                /* 单个资源失败不影响安装 */
              }
            }),
          );
        }
      } catch {
        /* 离线安装：等下次联网再补 */
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("listening-") && !KEEP.has(name)) await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (isAudio(url) || isApi(url)) return;

  if (request.mode === "navigate") {
    event.respondWith(navigation(request));
    return;
  }
  if (isData(url)) {
    event.respondWith(networkFirst(request, DATA));
    return;
  }
  if (isShell(url)) {
    event.respondWith(cacheFirst(request, SHELL));
  }
});
