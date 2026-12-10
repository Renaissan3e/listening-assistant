"""把 public/audio/*.mp3 压成 64 kbps 单声道。

课堂听的是人声，128 kbps 立体声有一半体积白花；64 kbps 单声道在教室一体机的
扬声器上听不出差别，但整个仓库的音频从 267 MB 降到 130 MB 左右，
一体机下载一条练习的时间也跟着减半。

只改音频文件本身：切点、beep、词级时间戳都存的是秒数，重编码前后时长不变，
所以 content/*.json 一个字节都不用动。

    python tools/prepare/shrink_audio.py --dry     # 只报告
    python tools/prepare/shrink_audio.py           # 真转
    python tools/prepare/shrink_audio.py --only lew-5b   # 只处理名字含 lew-5b 的

跑完可以再跑一次 verify_data.py，确认留白和切点没被影响。
"""

import argparse
import json
import os
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
AUDIO = os.path.join(ROOT, "public", "audio")
BITRATE = "64k"
TOLERANCE = 0.5  # 秒；重编码前后时长差超过这个就当成出错了


def probe(path):
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries",
         "format=duration,bit_rate:stream=channels,sample_rate",
         "-of", "json", path],
        capture_output=True, text=True, check=True,
    )
    data = json.loads(out.stdout)
    fmt = data.get("format", {})
    stream = (data.get("streams") or [{}])[0]
    return {
        "duration": float(fmt.get("duration") or 0),
        "bit_rate": int(fmt.get("bit_rate") or 0),
        "channels": int(stream.get("channels") or 0),
        "sample_rate": int(stream.get("sample_rate") or 0),
    }


def decoded_duration(path):
    """真正解码一遍得到的时长。有的 mp3 头部时长是估的（lew-5b-ch1-a 就少了 1.1 秒），
    切点是按解码后的音频算的，所以核对也要用解码后的时长。"""
    out = subprocess.run(
        ["ffmpeg", "-hide_banner", "-i", path, "-f", "null", "-"],
        capture_output=True, text=True,
    )
    last = 0.0
    for line in out.stderr.splitlines():
        for piece in line.replace("=", " ").split():
            if ":" in piece and piece.count(":") == 2:
                try:
                    h, m, s = piece.split(":")
                    last = max(last, int(h) * 3600 + int(m) * 60 + float(s))
                except ValueError:
                    continue
    return last


def shrink(path, dry):
    info = probe(path)
    already = info["bit_rate"] <= 72_000 and info["channels"] == 1
    before = os.path.getsize(path)
    if already:
        return before, before, "已经是 64k 单声道", False

    fd, tmp = tempfile.mkstemp(suffix=".mp3", dir=os.path.dirname(path))
    os.close(fd)
    try:
        subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", path,
             "-ac", "1", "-ar", "44100", "-b:a", BITRATE,
             "-codec:a", "libmp3lame", "-map_metadata", "-1", tmp],
            check=True,
        )
        # 时长按解码结果比：头部写的时长不一定准
        source = decoded_duration(path)
        after_source = decoded_duration(tmp)
        delta = abs(after_source - source)
        if delta > TOLERANCE:
            raise SystemExit(
                "%s：重编码后时长变了 %.2f 秒（%.2f → %.2f），停下"
                % (os.path.basename(path), delta, source, after_source)
            )
        after = os.path.getsize(tmp)
        note = "%.2f 秒" % source
        if dry:
            return before, after, note, False
        os.replace(tmp, path)
        return before, after, note, True
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true", help="只报告，不改文件")
    ap.add_argument("--only", default="", help="只处理文件名里含这个字符串的")
    args = ap.parse_args()

    names = sorted(n for n in os.listdir(AUDIO) if n.lower().endswith(".mp3"))
    if args.only:
        names = [n for n in names if args.only.lower() in n.lower()]
    if not names:
        print("没有要处理的音频")
        return

    total_before = total_after = 0
    changed = 0
    for name in names:
        before, after, note, done = shrink(os.path.join(AUDIO, name), args.dry)
        total_before += before
        total_after += after
        changed += 1 if done else 0
        print("%-28s %6.1f MB → %5.1f MB  %s" % (name, before / 1048576, after / 1048576, note))

    print("\n%d 条：%.1f MB → %.1f MB（省 %.0f%%）%s"
          % (len(names), total_before / 1048576, total_after / 1048576,
             (1 - total_after / max(1, total_before)) * 100,
             "，只是预演" if args.dry else "，已写回 %d 条" % changed))


if __name__ == "__main__":
    sys.exit(main())
