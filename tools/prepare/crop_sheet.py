"""Render every question's transcript crop into one contact sheet, for eyeballing.

    python tools/prepare/crop_sheet.py lew-5b-ch2-b

Writes crops-<id>.png next to the review screenshots
(%TEMP%/opencode/review-shots/fix-data) or to the path given as second argument.
"""
import json
import os
import sys

import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PUB = os.path.join(ROOT, "public")
DEFAULT_OUT = os.path.join(os.environ.get("TEMP", ""), "opencode", "review-shots", "fix-data")

cid = sys.argv[1]
out_dir = sys.argv[2] if len(sys.argv) > 2 else DEFAULT_OUT
with open(os.path.join(PUB, "content", cid + ".json"), encoding="utf-8") as f:
    c = json.load(f)
img = cv2.imdecode(np.fromfile(os.path.join(PUB, "source", cid + ".jpg"), dtype=np.uint8),
                   cv2.IMREAD_COLOR)
tiles = []
for q in c["questions"]:
    t = q.get("transcript")
    if not t:
        tile = np.full((60, img.shape[1], 3), 255, np.uint8)
        cv2.putText(tile, "Q%d NO CROP" % q["no"], (10, 40), cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 0, 255), 2)
        tiles.append(tile)
        continue
    top, bottom = int(t["top"]), int(t["bottom"])
    piece = img[max(0, top):bottom, :].copy()
    piece = cv2.copyMakeBorder(piece, 0, 4, 0, 0, cv2.BORDER_CONSTANT, value=(0, 0, 255))
    cv2.putText(piece, "Q%d %d-%d" % (q["no"], top, bottom), (4, 14),
                cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 140, 0), 1)
    tiles.append(piece)
sheet = np.vstack(tiles)
os.makedirs(out_dir, exist_ok=True)
path = os.path.join(out_dir, "crops-%s.png" % cid)
cv2.imwrite(path, sheet)
print(path, sheet.shape)
