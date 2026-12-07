"""Temp: measure how tall the printed text is drawn in a screenshot of the page.

    python tools/prepare/tmp_measure_font.py <png> [<png> ...]

For each PNG: rows that carry ink are grouped into bands (one band = one printed
line), and the median band height is reported. A line with ascenders and
descenders is about 0.95 em tall, so the printed font size is roughly
band / 0.95 -- the band height itself is the honest measurement.
"""
import sys

import numpy as np
from PIL import Image


def bands(path):
    img = Image.open(path).convert("L")
    a = np.asarray(img).astype(np.float32)
    ink = (a < 150).sum(axis=1)
    peak = int(ink.max())
    if peak < 4:
        return [], img.size
    threshold = max(3, peak * 0.06)
    out = []
    start = -1
    gap = 0
    for y, v in enumerate(ink):
        if v >= threshold:
            if start < 0:
                start = y
            gap = 0
        elif start >= 0:
            gap += 1
            if gap > 2:
                out.append((start, y - gap))
                start = -1
                gap = 0
    if start >= 0:
        out.append((start, len(ink) - 1))
    return [(a, b) for a, b in out if b - a >= 4], img.size


for path in sys.argv[1:]:
    bs, size = bands(path)
    heights = [b - a + 1 for a, b in bs]
    if not heights:
        print("%s: 没有文字" % path)
        continue
    h = float(np.median(heights))
    print("%-58s 图 %dx%d  行 %d  字高(墨迹带) 中位 %.1f px  字号约 %.1f px"
          % (path.split("\\")[-1], size[0], size[1], len(heights), h, h / 0.95))
