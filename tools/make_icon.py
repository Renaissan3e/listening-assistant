"""画站点图标（标签页 / 添加到主屏幕）。

主图是 public/favicon.svg，这里按同一套几何画 PNG：SVG 在旧浏览器和
iOS 主屏上不一定被用，多给几张位图更稳。

    python tools/make_icon.py            # 生成 public/*.png
    python tools/make_icon.py --preview  # 另存一张对比图到临时目录
"""
import argparse
import math
import os

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PUBLIC = os.path.join(ROOT, "public")

# 和 public/favicon.svg 里的数值一一对应（64×64 坐标系）
UNIT = 64
SS = 8  # 超采样倍数，缩小时边缘才不会毛
NAVY = (28, 63, 94)
CREAM = (244, 242, 236)
AMBER = (242, 193, 78)

BAND_R = 17
BAND_W = 7
BAND_C = (32, 32)
CUP_W, CUP_H, CUP_Y = 14.5, 20, 31.5


def _arc_points():
    """外圈弧：从 (15,35) 向上绕到 (49,35)，再落到耳罩顶。"""
    pts = [(15, 35), (15, 32)]
    for i in range(0, 181, 3):
        rad = (180 + i) * math.pi / 180  # 180° 在西、270° 在北、360° 在东
        pts.append((BAND_C[0] + BAND_R * math.cos(rad),
                    BAND_C[1] + BAND_R * math.sin(rad)))
    pts.append((49, 35))
    return pts


def draw_icon(size, radius=15):
    """radius=0 是给 iOS 主屏的：整张铺满，圆角交给系统自己切。"""
    s = size * SS / UNIT
    img = Image.new("RGBA", (size * SS, size * SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    box = lambda x0, y0, x1, y1: [round(v * s) for v in (x0, y0, x1, y1)]

    d.rounded_rectangle(box(0, 0, UNIT, UNIT), radius=radius * s, fill=NAVY)

    pts = [(x * s, y * s) for x, y in _arc_points()]
    w = BAND_W * s
    d.line(pts, fill=CREAM, width=round(w), joint="curve")
    for x, y in (pts[0], pts[-1]):
        d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=CREAM)

    for x0 in (8, UNIT - 8 - CUP_W):
        d.rounded_rectangle(box(x0, CUP_Y, x0 + CUP_W, CUP_Y + CUP_H),
                            radius=CUP_W / 2 * s, fill=AMBER)

    return img.resize((size, size), Image.LANCZOS)


def preview():
    """亮色/暗色标签栏各一条，图标按 16/20/32/48 实际像素排出来。"""
    W, H = 720, 300
    img = Image.new("RGB", (W, H), (244, 242, 236))
    d = ImageDraw.Draw(img)

    font = None
    for path in (r"C:\Windows\Fonts\msyh.ttc", r"C:\Windows\Fonts\msyhbd.ttc"):
        if os.path.exists(path):
            font = ImageFont.truetype(path, 14)
            break

    strips = [((26, 28, 32), (44, 47, 52), (200, 205, 212)),          # 暗色浏览器
              ((255, 255, 255), (230, 232, 236), (32, 33, 36))]       # 亮色浏览器
    for row, (bar, tab, fg) in enumerate(strips):
        top = 20 + row * 150
        d.rectangle([0, top, W, top + 120], fill=bar)
        # 当前标签
        d.rounded_rectangle([16, top + 16, 400, top + 76], radius=10, fill=tab)
        icon = draw_icon(20)
        img.paste(icon, (28, top + 36), icon)
        if font:
            d.text((58, top + 38), "听力助手", font=font, fill=fg)
        # 其他标签缩成几个灰块
        for i in range(3):
            d.rounded_rectangle([416 + i * 100, top + 26, 500 + i * 100, top + 50],
                                radius=8, fill=bar)
        # 实际像素尺寸
        x = 30
        for size in (16, 20, 32, 48):
            icon = draw_icon(size)
            y = top + 84 - size // 2 - 10
            d.rectangle([x - 6, y - 6, x + size + 6, y + size + 6], fill=(255, 255, 255))
            img.paste(icon, (x, y), icon)
            x += size + 34

    out_dir = os.environ.get("TEMP", ".")
    path = os.path.join(out_dir, "icon-preview.png")
    img.save(path)
    print(path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--preview", action="store_true")
    args = ap.parse_args()
    if args.preview:
        preview()
        return 0

    targets = [("favicon-32.png", 32, 15), ("favicon-192.png", 192, 15),
               ("favicon-512.png", 512, 15), ("apple-touch-icon.png", 180, 0)]
    for name, size, radius in targets:
        draw_icon(size, radius).save(os.path.join(PUBLIC, name))
        print("%-22s %d×%d%s" % (name, size, size, "" if radius else "  （满幅）"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
