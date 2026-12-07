"""Build the content JSON for one listening practice.

Pipeline: known transcript -> forced alignment (stable-ts / whisper) -> word timings.
Run once per practice; output is committed to public/content/.
"""
import difflib
import json
import os
import re
import subprocess
import sys
import tempfile

import stable_whisper

AUDIO_SRC = r"C:\Users\Yong Liu\桌面\26秋\课程资料\听力资料\LEW 5A+5B 听力音频\LEW 5B(CH1-3)\5B-CH2 B.mp3"
AUDIO_REL = "audio/lew-5b-ch2-b.mp3"
OUT_FILE = os.path.join("public", "content", "lew-5b-ch2-b.json")
INDEX_FILE = os.path.join("public", "content", "index.json")
AUDIO_OUT = os.path.join("public", AUDIO_REL)

# ---------------------------------------------------------------------------
# Transcript, in play order.
# ---------------------------------------------------------------------------
INTRO = (
    "Jane is listening to an advertisement on the radio. You now have 40 seconds "
    "to study the questions below. (40-second music) Now listen to the "
    "advertisement. When you hear a beep (beep), blacken the circle next to the "
    "best answer. The advertisement will be played two times. The advertisement "
    "will begin now."
)

P1 = ("This year Adventure World is twenty-one years old, and you're invited to "
      "our birthday party! Tell your schoolmates! Bring your mum and dad too!")
P2 = ("Have you ever visited a cave? I haven't, and that's why I love our "
      "thrilling new ride: Creepy Cave. Climb on and take an exciting ride into "
      "the dark! Also new is our daily parade of cartoon characters, and the "
      "Adventure World cable car! The views are fantastic!")
P3 = ("Most people have never taken a photo with a koala or a kangaroo but in our "
      "Wildlife Zone, you can! You can also feed the koalas -- don't miss out on "
      "this special experience! And how about a camel ride? Our new camel, "
      "Camilla, is very sweet and gentle!")
P4 = ("Tickets are one hundred and eighty dollars if you're aged between six and "
      "eighteen, and children under six are free! Adults cost two hundred and "
      "forty dollars, and a family pass is just six hundred and fifty dollars. "
      "Plus, in the month of September, you can use your ticket twice! That's two "
      "visits and you pay only once!")
P5 = ("Adventure World is open from quarter to ten in the morning to ten thirty "
      "at night. We're just twenty minutes by train from the city. Come to "
      "Adventure World today! You'll have the time of your life! There's a lot of "
      "fun waiting for you and your friends.")

Q = {
    1: "Question 1: Adventure World ____.",
    2: "Question 2: Who is this advertisement for?",
    3: "Question 3: Which picture does NOT show one of the new attractions at Adventure World?",
    4: "Question 4: What can you do in the Wildlife Zone?",
    5: "Question 5: For children younger than six, how much does a ticket to Adventure World cost?",
    6: "Question 6: In September, you can ____.",
    7: "Question 7: Adventure World is open ____.",
    8: "Question 8: The announcer says, 'You'll have the time of your life!' What does this mean?",
}

OUTRO = "Listen to the advertisement again and check your answers."

# (no, window_from, window_to, passage_from, passage_to, passage_text, question_text)
# The window is what a single question plays: passage (when it comes right
# before the question) + stem + answer pause. Questions that share an earlier
# passage get a stem-only window and keep the passage for "replay passage".
WINDOWS = [
    (1, 71.00, 98.72, 71.00, 105.14, P1, Q[1]),
    (2, 98.72, 113.13, 71.00, 105.14, P1, Q[2]),
    (3, 113.13, 156.48, 113.13, 148.52, P2, Q[3]),
    (4, 156.48, 198.31, 156.48, 190.36, P3, Q[4]),
    (5, 198.31, 249.43, 198.31, 255.32, P4, Q[5]),
    (6, 249.43, 263.33, 198.31, 255.32, P4, Q[6]),
    (7, 263.33, 300.57, 263.33, 310.54, P5, Q[7]),
    (8, 300.57, 318.49, 263.33, 310.54, P5, Q[8]),
]

BEEPS = [90.74, 105.14, 148.52, 190.36, 241.48, 255.32, 292.60, 310.54]
REPEAT = (324.80, 449.77)


def norm(token: str) -> str:
    return re.sub(r"[^a-z0-9']", "", token.lower())


def smooth(words):
    """Give every timed word a usable duration and keep the sequence monotonic."""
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


def align_window(model, audio_path, start, end, lines, wav_dir):
    """Forced-align one window and return display words with absolute timings."""
    wav = os.path.join(wav_dir, "%.2f_%.2f.wav" % (start, end))
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-ss", str(start), "-to", str(end),
         "-i", audio_path, "-ac", "1", "-ar", "16000", wav],
        check=True,
    )

    spoken = []
    for _, _, text in lines:
        spoken.extend(t for t in text.split() if "____" not in t)

    result = model.align(wav, " ".join(spoken), language="en")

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
            if "____" in tok:
                out_words.append({"w": tok, "blank": True})
            else:
                _, word = next(it, (None, None))
                if word is None:
                    out_words.append({"w": tok})
                else:
                    out_words.append({"w": tok,
                                      "s": round(start + word.start, 2),
                                      "e": round(start + word.end, 2)})
        flat.extend(w for w in out_words if "s" in w)
        out_lines.append({"who": who, "kind": kind, "words": out_words})
    smooth(flat)
    os.remove(wav)
    return out_lines


def main():
    os.makedirs(os.path.dirname(AUDIO_OUT), exist_ok=True)
    os.makedirs(os.path.dirname(OUT_FILE), exist_ok=True)
    if not os.path.exists(AUDIO_OUT):
        with open(AUDIO_SRC, "rb") as src, open(AUDIO_OUT, "wb") as dst:
            dst.write(src.read())

    model = stable_whisper.load_model("small.en", device="cpu")

    questions = []
    with tempfile.TemporaryDirectory() as wav_dir:
        for no, start, end, p_from, p_to, p_text, q_text in WINDOWS:
            lines = [("announcer", "passage", p_text), ("narrator", "question", q_text)] \
                if start <= p_from else [("narrator", "question", q_text)]
            aligned = align_window(model, AUDIO_OUT, start, end, lines, wav_dir)
            n_words = sum(1 for ln in aligned for w in ln["words"] if "s" in w)
            missing = sum(1 for ln in aligned for w in ln["words"]
                          if "s" not in w and not w.get("blank"))
            print("Q%d: %d timed, %d untimed" % (no, n_words, missing), flush=True)
            questions.append({
                "no": no,
                "from": start,
                "to": end,
                "beep": BEEPS[no - 1],
                "passage": {"from": p_from, "to": p_to,
                            "standalone": abs(p_from - start) > 0.01,
                            "has": "passage" in [ln["kind"] for ln in aligned]},
                "lines": aligned,
            })

    # Questions that share an earlier passage (Q2/Q6/Q8) get that passage's
    # lines copied in, so the teacher can read the source text on the page.
    # The timings are the ones already aligned in the owning question.
    for q in questions:
        if q["passage"]["has"]:
            continue
        owner = next(
            (o for o in questions
             if o["passage"]["has"] and abs(o["passage"]["from"] - q["passage"]["from"]) < 0.01),
            None,
        )
        if owner is None:
            continue
        shared = [ln for ln in owner["lines"] if ln["kind"] == "passage"]
        q["lines"] = [dict(ln, shared=True) for ln in shared] + q["lines"]

    content = {
        "id": "lew-5b-ch2-b",
        "book": "LEW 5B",
        "unit": "CH2",
        "title": "Practice B",
        "subtitle": "Jane is listening to an advertisement on the radio.",
        "audio": AUDIO_REL,
        "duration": 449.77,
        "intro": {"who": "narrator", "text": INTRO},
        "outro": {"who": "narrator", "text": OUTRO, "from": 318.49, "to": 322.40},
        "repeat": {"from": REPEAT[0], "to": REPEAT[1]},
        "questions": questions,
    }

    with open(OUT_FILE, "w", encoding="utf-8") as f:
        json.dump(content, f, ensure_ascii=False, separators=(",", ":"))
    print("wrote", OUT_FILE, os.path.getsize(OUT_FILE), "bytes")

    sample_dir = os.path.join("public", "content")
    index_path = os.path.join(sample_dir, "index.json")
    with open(index_path, "w", encoding="utf-8") as f:
        json.dump([{
            "id": content["id"],
            "book": content["book"],
            "unit": content["unit"],
            "title": content["title"],
            "subtitle": content["subtitle"],
            "questionCount": len(content["questions"]),
            "duration": content["duration"],
            "audio": content["audio"],
        }], f, ensure_ascii=False, indent=2)
    print("wrote", index_path)


if __name__ == "__main__":
    sys.exit(main())
