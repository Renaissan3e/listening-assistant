"""Local studio: fix an OCR draft and re-import one practice.

    python tools/prepare/studio.py \
        --audio-dir "<听力音频>/LEW 5B(CH1-3)" \
        --images-dir "<听力原文>/LEW 5B(CH1-3)" \
        --book "LEW 5B"

Open http://127.0.0.1:8770 . The page edits tools/prepare/fixes/<stem>.txt and
runs the same batch importer, so nothing here is a second implementation.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

sys.path.insert(0, os.path.dirname(__file__))

import fixes  # noqa: E402
from batch import find_pairs, parse_name, slug, from_ocr, audio_info, build_id  # noqa: E402

ARGS = None


def items():
    out = []
    for stem, audio, image in find_pairs(ARGS.audio_dir, ARGS.images_dir):
        meta = parse_name(stem)
        if not meta:
            continue
        meta["book"] = ARGS.book
        key = slug(stem)
        content_path = os.path.join(ARGS.out, "content", build_id(meta) + ".json")
        entry = {
            "stem": stem,
            "key": key,
            "title": "%s %s %s" % (meta["book"], meta["unit"], meta["title"]),
            "imported": os.path.exists(content_path),
            "hasFix": fixes.exists(key),
            "hasImage": bool(image),
        }
        if entry["imported"]:
            try:
                with open(content_path, encoding="utf-8") as f:
                    entry["questions"] = len(json.load(f)["questions"])
            except Exception:  # noqa: BLE001
                entry["questions"] = 0
        out.append(entry)
    return out


def draft_for(stem):
    key = slug(stem)
    text = fixes.path_for(key)
    if os.path.exists(text):
        with open(text, encoding="utf-8") as f:
            body = f.read()
        parsed = fixes.parse(body)
        segs = len(parsed["segments"])
    else:
        body = ""
        segs = 0
    return {"key": key, "text": body, "segments": segs}


def regenerate(stem, image, meta):
    from batch import write_draft

    return write_draft(stem, image, meta)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):  # keep the console quiet
        pass

    def _send(self, code, body, ctype="application/json; charset=utf-8"):
        data = body.encode("utf-8") if isinstance(body, str) else body
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _json(self, obj, code=200):
        self._send(code, json.dumps(obj, ensure_ascii=False))

    def do_GET(self):
        url = urlparse(self.path)
        qs = parse_qs(url.query)
        if url.path == "/":
            self._send(200, PAGE, "text/html; charset=utf-8")
            return
        if url.path == "/api/items":
            self._json({"items": items()})
            return
        if url.path == "/api/draft":
            stem = qs.get("stem", [""])[0]
            info = draft_for(stem)
            pair = next((p for p in find_pairs(ARGS.audio_dir, ARGS.images_dir)
                         if p[0] == stem), None)
            info["pauses"] = len(audio_info(pair[1], stem)[1]["long"]) if pair else 0
            self._json(info)
            return
        self._send(404, "not found")

    def do_POST(self):
        url = urlparse(self.path)
        length = int(self.headers.get("Content-Length", 0))
        payload = json.loads(self.rfile.read(length) or b"{}")

        if url.path == "/api/draft":
            key = payload.get("key", "")
            fixes.write(key, payload.get("text", ""))
            parsed = fixes.parse(payload.get("text", ""))
            self._json({"ok": True, "segments": len(parsed["segments"])})
            return

        if url.path == "/api/regenerate":
            stem = payload.get("stem", "")
            pair = next((p for p in find_pairs(ARGS.audio_dir, ARGS.images_dir)
                         if p[0] == stem), None)
            if not pair or not pair[2]:
                self._json({"ok": False, "error": "没有配对的原图"}, 400)
                return
            meta = parse_name(stem) or {}
            meta["book"] = ARGS.book
            text = regenerate(stem, pair[2], meta)
            self._json({"ok": True, "text": text})
            return

        if url.path == "/api/import":
            stem = payload.get("stem", "")
            cmd = [sys.executable, os.path.join(os.path.dirname(__file__), "batch.py"),
                   "--audio-dir", ARGS.audio_dir, "--images-dir", ARGS.images_dir,
                   "--book", ARGS.book, "--out", ARGS.out, "--only", stem]
            proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8",
                                  errors="replace")
            tail = (proc.stdout or "").strip().splitlines()[-3:]
            self._json({"ok": proc.returncode == 0 and "ok " in (proc.stdout or ""),
                        "output": "\n".join(tail),
                        "error": (proc.stderr or "").strip().splitlines()[-1:] or []})
            return

        self._send(404, "not found")


PAGE = r"""<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>备课台</title>
<style>
  :root{--bg:#f5f6f9;--surface:#fff;--surface2:#eceff5;--fg:#141821;--muted:#68707d;
        --line:#e1e5ec;--accent:#2f5ce0;--on:#fff;--ok:#157f3c;--okbg:#e4f5ea;--bad:#b42318;--badbg:#fdecea}
  @media (prefers-color-scheme:dark){:root{--bg:#0d1015;--surface:#151a21;--surface2:#1c232d;
        --fg:#e9edf4;--muted:#98a2b3;--line:#252d38;--accent:#6c8bff;--on:#0a0f1c;--ok:#4ade80;
        --okbg:#14261b;--bad:#f87171;--badbg:#2a1516}}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.55 "Inter","Noto Sans SC",system-ui,"Microsoft YaHei",sans-serif}
  header{display:flex;align-items:center;gap:10px;padding:12px 18px;border-bottom:1px solid var(--line)}
  header b{font-size:15px}
  main{display:grid;grid-template-columns:260px 1fr;height:calc(100dvh - 53px)}
  aside{border-right:1px solid var(--line);overflow:auto;padding:8px}
  .item{padding:9px 10px;border-radius:10px;cursor:pointer;display:flex;gap:8px;align-items:center}
  .item:hover{background:var(--surface2)}
  .item.on{background:var(--surface2)}
  .dot{width:8px;height:8px;border-radius:50%;background:var(--muted);flex:0 0 auto}
  .dot.ok{background:var(--ok)} .dot.fix{background:var(--accent)} .dot.bad{background:var(--bad)}
  .name{font-weight:600;font-size:13px}
  .sub{font-size:11.5px;color:var(--muted)}
  section{display:flex;flex-direction:column;min-width:0;padding:14px 16px;gap:10px}
  .row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  textarea{flex:1;width:100%;min-height:0;resize:none;border:1px solid var(--line);border-radius:12px;
           background:var(--surface);color:var(--fg);padding:14px 16px;font:14px/1.75 ui-monospace,Consolas,monospace}
  button{height:36px;padding:0 14px;border-radius:10px;border:1px solid var(--line);background:var(--surface);
         color:var(--fg);font-weight:600;cursor:pointer}
  button.primary{background:var(--accent);border-color:var(--accent);color:var(--on)}
  button:disabled{opacity:.45;cursor:default}
  .pill{font-size:12px;padding:2px 8px;border-radius:999px;background:var(--surface2);color:var(--muted)}
  .pill.ok{background:var(--okbg);color:var(--ok)} .pill.bad{background:var(--badbg);color:var(--bad)}
  #out{font-size:12.5px;color:var(--muted);white-space:pre-wrap;min-height:18px}
  .hint{font-size:12.5px;color:var(--muted)}
  @media(max-width:760px){main{grid-template-columns:1fr;grid-template-rows:auto 1fr}aside{max-height:34vh;border-right:0;border-bottom:1px solid var(--line)}}
</style></head>
<body>
<header><b>备课台</b><span class="hint">改原文 → 保存 → 导入，一条练习一次</span></header>
<main>
  <aside id="list"></aside>
  <section>
    <div class="row">
      <b id="title">选一条练习</b>
      <span class="pill" id="meta"></span>
      <span style="flex:1"></span>
      <button id="regen">重新识别</button>
      <button id="save">保存</button>
      <button class="primary" id="run">保存并导入</button>
    </div>
    <div class="hint">每个 <code>[segment n]</code> 对应一次答题停顿；<code>说话人: 正文</code> 会显示在左边。</div>
    <textarea id="editor" spellcheck="false" placeholder="选择左侧练习"></textarea>
    <div id="out"></div>
  </section>
</main>
<script>
let cur = null;
const $ = (id) => document.getElementById(id);

async function load() {
  const r = await fetch('/api/items'); const { items } = await r.json();
  $('list').innerHTML = '';
  for (const it of items) {
    const el = document.createElement('div');
    el.className = 'item'; el.dataset.key = it.key;
    const cls = it.imported ? (it.hasFix ? 'ok' : 'ok') : (it.hasFix ? 'fix' : 'bad');
    el.innerHTML = `<span class="dot ${cls}"></span><span><div class="name">${it.title}</div>
      <div class="sub">${it.imported ? it.questions + ' 段 · 已导入' : '未导入'}${it.hasFix ? ' · 有校对稿' : ''}</div></span>`;
    el.onclick = () => open(it);
    $('list').appendChild(el);
  }
}

async function open(it) {
  cur = it;
  [...$('list').children].forEach(c => c.classList.toggle('on', c.dataset.key === it.key));
  $('title').textContent = it.title;
  $('out').textContent = '';
  const r = await fetch('/api/draft?stem=' + encodeURIComponent(it.stem));
  const d = await r.json();
  $('editor').value = d.text;
  $('meta').textContent = d.segments ? `${d.segments} 段 / ${d.pauses} 个停顿` : `需要 ${d.pauses} 段`;
  $('meta').className = 'pill' + (d.segments === d.pauses ? ' ok' : ' bad');
}

$('save').onclick = async () => {
  if (!cur) return;
  const r = await fetch('/api/draft', {method:'POST', headers:{'content-type':'application/json'},
    body: JSON.stringify({key: cur.key, text: $('editor').value})});
  const d = await r.json();
  $('out').textContent = `已保存：${d.segments} 段`;
  load();
};

$('run').onclick = async () => {
  if (!cur) return;
  $('run').disabled = true; $('out').textContent = '导入中…（对齐需要几分钟）';
  await fetch('/api/draft', {method:'POST', headers:{'content-type':'application/json'},
    body: JSON.stringify({key: cur.key, text: $('editor').value})});
  const r = await fetch('/api/import', {method:'POST', headers:{'content-type':'application/json'},
    body: JSON.stringify({stem: cur.stem})});
  const d = await r.json();
  $('out').textContent = (d.ok ? '✅ ' : '⚠️ ') + d.output + (d.error && d.error.length ? '\n' + d.error.join('\n') : '');
  $('run').disabled = false;
  load();
};

$('regen').onclick = async () => {
  if (!cur) return;
  if (!confirm('用 OCR 结果覆盖当前编辑内容？')) return;
  const r = await fetch('/api/regenerate', {method:'POST', headers:{'content-type':'application/json'},
    body: JSON.stringify({stem: cur.stem})});
  const d = await r.json();
  if (d.ok) { $('editor').value = d.text; $('out').textContent = '已按 OCR 重新生成，记得保存'; }
  else $('out').textContent = d.error || '失败';
};

load();
</script></body></html>
"""


def main():
    global ARGS
    ap = argparse.ArgumentParser()
    ap.add_argument("--audio-dir", required=True)
    ap.add_argument("--images-dir", required=True)
    ap.add_argument("--book", required=True)
    ap.add_argument("--out", default=os.path.join(os.path.dirname(os.path.dirname(
        os.path.dirname(os.path.abspath(__file__)))), "public"))
    ap.add_argument("--port", type=int, default=8770)
    ap.add_argument("--no-browser", action="store_true")
    ARGS = ap.parse_args()

    server = ThreadingHTTPServer(("127.0.0.1", ARGS.port), Handler)
    url = "http://127.0.0.1:%d/" % ARGS.port
    print("备课台：%s" % url)
    if not ARGS.no_browser:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    server.serve_forever()


if __name__ == "__main__":
    main()
