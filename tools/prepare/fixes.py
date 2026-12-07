"""Corrected transcripts.

OCR gets most of a page right but occasionally drops a pause marker or a line.
A fix file keeps the corrected text next to the OCR result so a re-import does
not need any code change:

    [intro]
    Jane is listening to an advertisement on the radio. ...

    [segment 1]
    Announcer: This year Adventure World is twenty-one years old ...
    Narrator: Question 1: Adventure World ____.

    [segment 2]
    ...

One segment per answer pause, in order. "Who: text" sets the speaker label;
a line without a label continues the previous speaker.
"""
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
FIX_DIR = os.path.join(HERE, "fixes")

SPEAKER_RE = re.compile(r"^([A-Z][A-Za-z .'\-]{0,22})\s*:\s*(.*)$")
HEAD_RE = re.compile(r"^\[(intro|segment\s*(\d+)|outro)\]\s*$", re.I)


def path_for(stem_slug):
    return os.path.join(FIX_DIR, stem_slug + ".txt")


def exists(stem_slug):
    return os.path.exists(path_for(stem_slug))


def parse(text):
    """Return {"intro": str, "segments": [[(who, text), ...]], "outro": str}."""
    intro = []
    outro = []
    segments = []
    current = None
    who = "Announcer"

    for raw in text.splitlines():
        line = raw.strip()
        m = HEAD_RE.match(line)
        if m:
            head = m.group(1).lower()
            if head == "intro":
                current = intro
            elif head == "outro":
                current = outro
            else:
                segments.append([])
                current = segments[-1]
            who = "Announcer"
            continue
        if not line or line.startswith("#"):
            continue
        if current is None:
            current = intro
        sm = SPEAKER_RE.match(line)
        if sm:
            who = sm.group(1).strip()
            line = sm.group(2).strip()
            if not line:
                continue
        current.append({"who": who, "text": line})

    return {
        "intro": " ".join(x["text"] for x in intro).strip(),
        "segments": segments,
        "outro": " ".join(x["text"] for x in outro).strip(),
    }


def load(stem_slug):
    p = path_for(stem_slug)
    if not os.path.exists(p):
        return None
    with open(p, encoding="utf-8") as f:
        return parse(f.read())


def write(stem_slug, text):
    os.makedirs(FIX_DIR, exist_ok=True)
    with open(path_for(stem_slug), "w", encoding="utf-8") as f:
        f.write(text.rstrip() + "\n")


def dump(stem_slug, title, intro, segments):
    """Render a draft in the editable format."""
    out = ["# %s" % title, ""]
    if intro:
        out += ["[intro]", intro, ""]
    for i, lines in enumerate(segments, 1):
        out.append("[segment %d]" % i)
        for ln in lines:
            out.append("%s: %s" % (ln["who"], ln["text"]))
        out.append("")
    return "\n".join(out)
