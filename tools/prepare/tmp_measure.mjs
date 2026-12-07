// Temp: drive headless Edge over CDP, open a 讲评 page at a given viewport,
// optionally click 适应宽度, and report how big the printed transcript is drawn.
//
//   node tools/prepare/tmp_measure.mjs <url> <width> <height> <outPrefix> [fit]
//
// Writes <outPrefix>-full.png (viewport) and <outPrefix>-shot.png (the printed
// screenshot only) and prints one JSON line.
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [url, width, height, outPrefix, mode] = process.argv.slice(2);
const W = Number(width);
const H = Number(height);
const PORT = 9333;
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

const profile = mkdtempSync(join(tmpdir(), "la-edge-"));
const edge = spawn(EDGE, [
  "--headless=new",
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-gpu",
  "--hide-scrollbars",
  `--window-size=${W},${H}`,
  "about:blank",
], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function target() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find((t) => t.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      /* not up yet */
    }
    await sleep(250);
  }
  throw new Error("edge did not start");
}

const ws = new WebSocket(await target());
await new Promise((r) => ws.addEventListener("open", r, { once: true }));

let seq = 0;
const pending = new Map();
ws.addEventListener("message", (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(JSON.stringify(msg.error)));
    else resolve(msg.result);
  }
});

function send(method, params = {}) {
  const id = ++seq;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}

async function evaluate(expression) {
  const out = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (out.exceptionDetails) throw new Error(JSON.stringify(out.exceptionDetails));
  return out.result.value;
}

try {
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", {
    width: W, height: H, deviceScaleFactor: 1, mobile: false,
  });
  await send("Page.navigate", { url });

  let ready = false;
  for (let i = 0; i < 80 && !ready; i++) {
    await sleep(250);
    ready = await evaluate(`(() => {
      const svg = document.querySelector("svg.shot");
      if (!svg) return false;
      const img = svg.querySelector("image");
      const r = svg.getBoundingClientRect();
      return !!img && r.width > 40;
    })()`);
  }
  if (!ready) throw new Error("printed screenshot never appeared");

  if (mode === "fit") {
    await evaluate(`(() => {
      const btn = [...document.querySelectorAll(".zoom-ctl .seg-btn")]
        .find((b) => b.textContent.trim() === "适应宽度");
      if (!btn) throw new Error("no 适应宽度 button");
      btn.click();
      return true;
    })()`);
  }
  await sleep(900);

  const info = await evaluate(`(() => {
    const svg = document.querySelector("svg.shot");
    const body = document.querySelector(".shot-body");
    const r = svg.getBoundingClientRect();
    const b = body.getBoundingClientRect();
    const vb = svg.viewBox.baseVal;
    const on = document.querySelector(".zoom-ctl .seg-btn.on");
    const x0 = Math.max(r.x, b.x);
    const y0 = Math.max(r.y, b.y);
    const x1 = Math.min(r.right, b.right);
    const y1 = Math.min(r.bottom, b.bottom);
    return {
      viewport: { w: innerWidth, h: innerHeight },
      svgWidth: r.width,
      svgHeight: r.height,
      viewBoxWidth: vb.width,
      viewBoxHeight: vb.height,
      scale: r.width / vb.width,
      zoomButton: on ? on.textContent.trim() : null,
      bodyClientWidth: body.clientWidth,
      bodyScrollWidth: body.scrollWidth,
      docScrollWidth: document.documentElement.scrollWidth,
      visible: { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) },
    };
  })()`);

  const shot = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(`${outPrefix}-full.png`, Buffer.from(shot.data, "base64"));
  // only the part of the printed page that is actually on screen, in viewport
  // coordinates, so nothing else on the page lands in the measurement
  const clip = await send("Page.captureScreenshot", {
    format: "png",
    clip: {
      x: Math.round(info.visible.x),
      y: Math.round(info.visible.y),
      width: Math.max(1, Math.round(info.visible.w)),
      height: Math.max(1, Math.round(info.visible.h)),
      scale: 1,
    },
  });
  writeFileSync(`${outPrefix}-shot.png`, Buffer.from(clip.data, "base64"));

  console.log(JSON.stringify(info));
} finally {
  ws.close();
  edge.kill();
}
