"""One local server for the whole site: playback, import, corrections, publish.

    python tools/serve.py

Open http://127.0.0.1:8780 . The built site is served from dist/, content and
audio from public/ (so a new import shows up without rebuilding), and the
备课 page talks to /api/* here. Import runs the same pipeline as batch.py.
"""
import argparse
import base64
import json
import mimetypes
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "prepare"))

import batch  # noqa: E402
import fixes  # noqa: E402

PUBLIC = os.path.join(ROOT, "public")
DIST = os.path.join(ROOT, "dist")
JOBS = {}
MODEL = None
MODEL_LOCK = threading.Lock()


def get_model():
    global MODEL
    with MODEL_LOCK:
        if MODEL is None:
            MODEL = batch.load_model()
        return MODEL


def new_job(kind):
    jid = uuid.uuid4().hex[:8]
    JOBS[jid] = {"id": jid, "kind": kind, "status": "running", "log": []}
    return jid


def log(jid, message):
    JOBS[jid]["log"].append(message)


def write_fix_from_content(content):
    """Seed the correction draft from what was just aligned."""
    segments = []
    for question in content["questions"]:
        lines = []
        for line in question["lines"]:
            text = " ".join(w["w"] for w in line["words"] if w.get("w"))
            if text:
                lines.append({"who": line.get("who", "Narrator"), "text": text})
        segments.append(lines)
    fixes.write(content["id"],
                fixes.dump(content["id"], content["title"], "", segments))


def index_entry(content):
    return {
        "id": content["id"], "book": content["book"], "unit": content["unit"],
        "title": content["title"], "subtitle": content.get("subtitle", ""),
        "questionCount": len(content["questions"]),
        "duration": content["duration"], "audio": content["audio"],
    }


def run_import(jid, meta, audio_tmp, image_tmp):
    try:
        cid = batch.build_id(meta)
        log(jid, "开始：%s" % cid)
        content, flags = batch.build_one(
            get_model(), cid, audio_tmp, image_tmp, meta, PUBLIC,
            progress=lambda m: log(jid, m), fix_key=cid, content_id=cid,
        )
        os.makedirs(os.path.join(PUBLIC, "source"), exist_ok=True)
        ext = os.path.splitext(image_tmp)[1].lower() or ".jpg"
        shutil.copyfile(image_tmp, os.path.join(PUBLIC, "source", cid + ext))
        batch.merge_index(PUBLIC, [index_entry(content)])
        write_fix_from_content(content)
        log(jid, "完成：%d 段" % len(content["questions"]))
        JOBS[jid].update(status="done", contentId=cid)
    except Exception as exc:  # noqa: BLE001
        log(jid, "失败：%s" % exc)
        JOBS[jid]["status"] = "error"
    finally:
        for path in (audio_tmp, image_tmp):
            try:
                os.remove(path)
            except OSError:
                pass


def run_reimport(jid, cid):
    try:
        content_path = os.path.join(PUBLIC, "content", cid + ".json")
        with open(content_path, encoding="utf-8") as f:
            content = json.load(f)
        audio = os.path.join(PUBLIC, "audio", cid + ".mp3")
        if not os.path.exists(audio):
            raise RuntimeError("找不到音频 %s.mp3" % cid)
        image = next((os.path.join(PUBLIC, "source", cid + ext)
                      for ext in (".jpg", ".jpeg", ".png")
                      if os.path.exists(os.path.join(PUBLIC, "source", cid + ext))), None)
        if not image:
            raise RuntimeError("找不到原图（source/%s.jpg）" % cid)

        meta = {"book": content["book"], "unit": content["unit"],
                "title": content["title"], "rest": content.get("rest", "")}
        tmpdir = tempfile.mkdtemp(prefix="la_re_")
        audio_tmp = os.path.join(tmpdir, "a.mp3")
        image_tmp = os.path.join(tmpdir, "i" + os.path.splitext(image)[1])
        shutil.copyfile(audio, audio_tmp)
        shutil.copyfile(image, image_tmp)
        log(jid, "重新导入：%s" % cid)
        run_import(jid, meta, audio_tmp, image_tmp)
    except Exception as exc:  # noqa: BLE001
        log(jid, "失败：%s" % exc)
        JOBS[jid]["status"] = "error"


def run_publish(jid):
    cmds = [
        ["git", "add", "-A"],
        ["git", "-c", "user.name=Listening Assistant",
         "-c", "user.email=assistant@localhost", "commit", "-m",
         "导入素材 %s" % time.strftime("%Y-%m-%d %H:%M")],
        ["git", "push", "origin", "main"],
    ]
    try:
        for cmd in cmds:
            log(jid, "$ " + " ".join(cmd[1:]))
            proc = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True,
                                  encoding="utf-8", errors="replace")
            out = ((proc.stdout or "") + (proc.stderr or "")).strip()
            if out:
                log(jid, out[-1500:])
            if proc.returncode != 0:
                if "nothing to commit" in out or "no changes added" in out:
                    continue
                raise RuntimeError("命令失败：%s" % " ".join(cmd[:3]))
        log(jid, "已推送，GitHub Actions 会自动构建。")
        JOBS[jid]["status"] = "done"
    except Exception as exc:  # noqa: BLE001
        log(jid, str(exc))
        JOBS[jid]["status"] = "error"


def state():
    path = os.path.join(PUBLIC, "content", "index.json")
    items = []
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            items = json.load(f)
    for item in items:
        item["hasFix"] = fixes.exists(item["id"])
        item["hasSource"] = any(
            os.path.exists(os.path.join(PUBLIC, "source", item["id"] + ext))
            for ext in (".jpg", ".jpeg", ".png"))
    return {"items": items}


def draft(cid):
    text = ""
    path = fixes.path_for(cid)
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            text = f.read()
    parsed = fixes.parse(text)
    pauses = 0
    audio = os.path.join(PUBLIC, "audio", cid + ".mp3")
    if os.path.exists(audio):
        pauses = len(batch.audio_info(audio, cid)[1]["long"])
    return {"id": cid, "text": text, "segments": len(parsed["segments"]),
            "pauses": pauses}


def make_draft(cid):
    image = next((os.path.join(PUBLIC, "source", cid + ext)
                  for ext in (".jpg", ".jpeg", ".png")
                  if os.path.exists(os.path.join(PUBLIC, "source", cid + ext))), None)
    if not image:
        raise RuntimeError("没有原图，无法重新识别")
    found = batch.from_ocr(image, cid)
    segs = found["segments"]
    intro_lines = [ln for ln in segs[0] if ln["who"] == "intro"] if segs else []
    segs = [([ln for ln in s if ln["who"] != "intro"] or s) for s in segs]
    if segs:
        segs = segs[:-1]
    intro = " ".join(ln["text"] for ln in intro_lines).strip()
    text = fixes.dump(cid, cid, intro, segs)
    fixes.write(cid, text)
    return text


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _cors(self):
        origin = self.headers.get("Origin")
        if not origin:
            return
        if origin in ("https://listening-assistant.netlify.app", "http://127.0.0.1:8780",
                      "http://localhost:8780") or origin.endswith(".netlify.app"):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "content-type")
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Vary", "Origin")

    def _json(self, obj, code=200):
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self._cors()
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _file(self, path):
        if not os.path.isfile(path):
            return False
        data = open(path, "rb").read()
        ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
        return True

    def _body(self):
        length = int(self.headers.get("Content-Length", 0))
        return json.loads(self.rfile.read(length) or b"{}")

    def do_GET(self):
        url = urlparse(self.path)
        qs = parse_qs(url.query)
        path = url.path

        if path == "/api/state":
            self._json(state())
            return
        if path == "/api/draft":
            self._json(draft(qs.get("id", [""])[0]))
            return
        if path == "/api/job":
            job = JOBS.get(qs.get("id", [""])[0])
            self._json(job or {"status": "missing", "log": []})
            return

        rel = path.lstrip("/")
        for base in (PUBLIC, DIST):
            if rel and self._file(os.path.join(base, rel)):
                return
        if not os.path.splitext(rel)[1] and self._file(os.path.join(DIST, "index.html")):
            return
        self.send_response(404)
        self.end_headers()

    def do_POST(self):
        url = urlparse(self.path)
        try:
            payload = self._body()
            if url.path == "/api/import":
                meta = payload["meta"]
                meta.setdefault("rest",
                                batch.slug(meta.get("title", "")).replace("practice-", "") or "x")
                jid = new_job("import")
                tmpdir = tempfile.mkdtemp(prefix="la_up_")
                audio_tmp = os.path.join(tmpdir, "a" + (payload.get("audioExt") or ".mp3"))
                image_tmp = os.path.join(tmpdir, "i" + (payload.get("imageExt") or ".jpg"))
                with open(audio_tmp, "wb") as f:
                    f.write(base64.b64decode(payload["audio"]))
                with open(image_tmp, "wb") as f:
                    f.write(base64.b64decode(payload["image"]))
                threading.Thread(target=run_import, args=(jid, meta, audio_tmp, image_tmp),
                                 daemon=True).start()
                self._json({"job": jid})
                return
            if url.path == "/api/reimport":
                jid = new_job("reimport")
                threading.Thread(target=run_reimport, args=(jid, payload["id"]),
                                 daemon=True).start()
                self._json({"job": jid})
                return
            if url.path == "/api/draft":
                fixes.write(payload["id"], payload.get("text", ""))
                parsed = fixes.parse(payload.get("text", ""))
                self._json({"ok": True, "segments": len(parsed["segments"])})
                return
            if url.path == "/api/regenerate":
                try:
                    text = make_draft(payload["id"])
                    self._json({"ok": True, "text": text})
                except Exception as exc:  # noqa: BLE001
                    self._json({"ok": False, "error": str(exc)}, 400)
                return
            if url.path == "/api/publish":
                jid = new_job("publish")
                threading.Thread(target=run_publish, args=(jid,), daemon=True).start()
                self._json({"job": jid})
                return
            self._json({"error": "unknown"}, 404)
        except Exception as exc:  # noqa: BLE001
            self._json({"error": str(exc)}, 500)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8780)
    ap.add_argument("--no-build", action="store_true")
    ap.add_argument("--open", action="store_true", help="启动后用浏览器打开")
    args = ap.parse_args()

    url = "http://127.0.0.1:%d/" % args.port

    try:
        server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    except OSError:
        # already running: just show it
        if args.open:
            import webbrowser
            webbrowser.open(url)
        print("服务已在运行：%s" % url)
        return

    if not args.no_build and not os.path.exists(os.path.join(DIST, "index.html")):
        print("构建站点…")
        subprocess.run("npm run build", cwd=ROOT, shell=True)

    print("备课+播放：%s" % url)
    if args.open:
        import threading
        import webbrowser
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    server.serve_forever()


if __name__ == "__main__":
    main()
