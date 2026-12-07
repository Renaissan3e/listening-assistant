"""Temp: transcribe a question's audio (from -> beep) with faster-whisper small.en
and print it next to the stem/options now in the data.

Reference only: a transcript is not a substitute for a human ear.

    python tools/prepare/tmp_whisper_stems.py leap-5a-ch6-practice-2:3,4,5 ...
"""
import json
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
PUBLIC = os.path.join(ROOT, "public")

from faster_whisper import WhisperModel  # noqa: E402


def main():
    model = WhisperModel("small.en", device="cpu", compute_type="int8")
    for spec in sys.argv[1:]:
        cid, nos = spec.split(":")
        with open(os.path.join(PUBLIC, "content", cid + ".json"), encoding="utf-8") as f:
            content = json.load(f)
        audio = os.path.join(PUBLIC, "audio", cid + ".mp3")
        for no in [int(x) for x in nos.split(",")]:
            q = next(q for q in content["questions"] if q["no"] == no)
            start, end = q["from"], q["beep"]
            wav = os.path.join(tempfile.gettempdir(), "la_whisper_%s_%d.wav" % (cid, no))
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "%.3f" % start,
                            "-to", "%.3f" % end, "-i", audio, "-ac", "1", "-ar", "16000", wav],
                           check=True)
            segments, _info = model.transcribe(wav, language="en", beam_size=5,
                                               condition_on_previous_text=False)
            segs = [(s.start, s.end, s.text.strip()) for s in segments]
            os.remove(wav)
            print("\n=== %s Q%s  (%.2f -> %.2f) ===" % (cid, no, start, end))
            print("数据 stem   : %r" % q.get("stem"))
            print("数据 options: %r" % q.get("options"))
            print("whisper 全文: %s" % " ".join(t for _s, _e, t in segs))
            print("whisper 末段:")
            for s, e, t in segs[-4:]:
                print("   %6.2f-%6.2f  %s" % (s, e, t))
            sys.stdout.flush()


if __name__ == "__main__":
    main()
