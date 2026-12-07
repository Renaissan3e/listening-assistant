"""One-off: copy each practice's transcript scan into public/source/<id>.jpg.

The web prep page needs the page image to re-run OCR after a correction, and
the original library folders may not exist on the machine the site runs on.
"""
import os
import shutil
import sys

sys.path.insert(0, os.path.dirname(__file__))

from batch import find_pairs, parse_name, build_id  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "public", "source")
LIB = r"C:\Users\Yong Liu\桌面\26秋\课程资料\听力资料"

BOOKS = [
    ("LEW 5A", "LEW 5A+5B 听力音频/LEW 5A(CH6)", "LEW 5A+5B 听力原文/LEW 5A(CH6)"),
    ("LEW 5B", "LEW 5A+5B 听力音频/LEW 5B(CH1-3)", "LEW 5A+5B 听力原文/LEW 5B(CH1-3)"),
    ("LEAP 5A", "LEAP 5A+5B 听力音频/LEAP 5A(CH6-7)", "LEAP 5A+5B 听力原文/LEAP 5A(CH6-7)"),
    ("LEAP 5B", "LEAP 5A+5B 听力音频/LEAP 5B(CH1-3)", "LEAP 5A+5B 听力原文/LEAP 5B(CH1-3)"),
]


def main():
    os.makedirs(OUT, exist_ok=True)
    n = 0
    for book, adir, idir in BOOKS:
        for stem, _audio, image in find_pairs(os.path.join(LIB, adir), os.path.join(LIB, idir)):
            meta = parse_name(stem)
            if not meta or not image:
                continue
            meta["book"] = book
            dest = os.path.join(OUT, build_id(meta) + ".jpg")
            shutil.copyfile(image, dest)
            n += 1
    print("copied", n, "images to", OUT)


if __name__ == "__main__":
    main()
