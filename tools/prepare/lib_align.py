"""Forced alignment helpers shared by the batch importer."""
import difflib
import os
import re
import subprocess

import stable_whisper


def norm(token: str) -> str:
    return re.sub(r"[^a-z0-9']", "", token.lower())


def clip(src, start, end, out):
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-ss", str(start), "-to", str(end),
         "-i", src, "-ac", "1", "-ar", "16000", out],
        check=True,
    )
    return out


def smooth(words):
    prev_end = None
    for i, w in enumerate(words):
        if "s" not in w:
            continue
        if prev_end is not None and w["s"] < prev_end - 0.02:
            w["s"] = round(prev_end, 2)
        if w["e"] - w["s"] < 0.06:
            nxt = next((x["s"] for x in words[i + 1:] if "s" in x), None)
            target = round(w["s"] + 0.10, 2)
            w["e"] = round(min(target, nxt), 2) if nxt and nxt > w["s"] else target
        prev_end = w["e"]


def align_lines(model, wav_path, offset, lines):
    """Align [(who, kind, text)] to one audio clip; timings are absolute."""
    spoken = []
    for _who, _kind, text in lines:
        spoken.extend(t for t in text.split() if t.strip())
    text = " ".join(spoken)
    try:
        result = model.align(wav_path, text, language="en", verbose=False)
    except Exception:
        return None

    words = []
    for seg in result.segments:
        words.extend(w for w in (seg.words or []) if w.word and w.word.strip())

    if len(words) == len(spoken):
        mapping = list(zip(spoken, words))
    else:
        sm = difflib.SequenceMatcher(a=[norm(t) for t in spoken],
                                     b=[norm(w.word) for w in words])
        mapping = []
        for tag, i1, i2, j1, j2 in sm.get_opcodes():
            if tag == "equal":
                mapping.extend(zip(spoken[i1:i2], words[j1:j2]))
            elif tag in ("replace", "delete"):
                span = words[j1:j2]
                for k, tok in enumerate(spoken[i1:i2]):
                    mapping.append((tok, span[min(k, len(span) - 1)] if span else None))

    it = iter(mapping)
    out_lines = []
    flat = []
    for who, kind, text in lines:
        out_words = []
        for tok in text.split():
            _, word = next(it, (None, None))
            if word is None:
                out_words.append({"w": tok})
            else:
                out_words.append({"w": tok,
                                  "s": round(offset + word.start, 2),
                                  "e": round(offset + word.end, 2)})
        flat.extend(w for w in out_words if "s" in w)
        out_lines.append({"who": who, "kind": kind, "words": out_words})
    smooth(flat)
    return out_lines


def load_model(size="small.en"):
    return stable_whisper.load_model(size, device="cpu")
