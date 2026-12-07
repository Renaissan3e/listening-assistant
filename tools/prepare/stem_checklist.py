"""Draft the proofreading list for stems that OCR damaged.

Nothing here is written into the data: a swallowed blank ("Adventure World ."),
a jammed option row or a glued word is left exactly as the scan produced it, and
this script only collects the lines a human has to confirm. The drafts live in
tools/prepare/fixes-draft/ -- confirmed text goes into tools/prepare/fixes/ and
the exercise is re-imported.

    python tools/prepare/stem_checklist.py
"""
import glob
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)

from add_stems import page_stem, split_options  # noqa: E402
from lib_rows import assign_rows, page_rows  # noqa: E402

PUBLIC = os.path.join(ROOT, "public")
OUT = os.path.join(HERE, "fixes-draft")

CHECKS = [
    ("题面里没有问号（这一类印刷上都是填空）", lambda s: "?" not in s),
    ("填空被吞：句尾只剩一个标点", lambda s: re.search(r"\s[._\-—·]\s*$", s)),
    ("填空被吞：冒号前是空的", lambda s: re.search(r"(?:\s|[_\-—·]):\s*$", s)),
    ("填空被吞：句中下划线粘在词上", lambda s: re.search(r"\w_\w", s)),
    ("填空被吞：句子没有结尾标点", lambda s: re.search(r"[a-z]$", s)),
    ("选项挤在一行（字母不全，没法拆）",
     lambda s: len(re.findall(r"(?:(?<=\s)|^)[a-d][.)]?\s+", s)) >= 2 and split_options(s) is None),
    ("单词粘在一起", lambda s: any(re.search(r"[a-z][A-Z]", t) or (t.isalpha() and len(t) >= 14)
                                   for t in re.findall(r"[A-Za-z']+", s))),
    ("引号前后缺空格", lambda s: re.search(r"[a-zA-Z][‘“]", s) or re.search(r"[’”][A-Za-z]", s)
     or re.search(r"[a-zA-Z]'[A-Za-z][^']*'", s)),
    ("扫描出来的符号不是引号", lambda s: re.search(r"[·—]", s)),
]


def question_text(question):
    return " ".join(w["w"] for ln in question["lines"] for w in ln["words"] if w.get("w"))


def main():
    os.makedirs(OUT, exist_ok=True)
    lines = ["# 题干校对清单（草稿）", "",
             "由 `python tools/prepare/stem_checklist.py` 生成，**数据里一个字都没改**。",
             "每一行都要人核对：确认后把改好的题面写进 `tools/prepare/fixes/<id>.txt` 对应的",
             "`[segment N]`（Narrator 的那一行），再重新导入该练习。",
             "",
             "清单是按规则挑出来的，**会有误报**（例如「没有问号」也可能是正常的指令句）；",
             "核对后没问题的直接跳过。", ""]

    items = []
    no_printed = []
    for path in sorted(glob.glob(os.path.join(PUBLIC, "content", "*.json"))):
        if path.endswith("index.json"):
            continue
        with open(path, encoding="utf-8") as f:
            content = json.load(f)
        cid = content["id"]
        image = next((os.path.join(PUBLIC, "source", cid + ext)
                      for ext in (".jpg", ".jpeg", ".png")
                      if os.path.exists(os.path.join(PUBLIC, "source", cid + ext))), None)
        rows = owned = None
        if image:
            rows, _w, _h = page_rows(image, cid)
            owned = assign_rows(rows, [question_text(q) for q in content["questions"]])
        for qi, q in enumerate(content["questions"]):
            stem = q.get("stem")
            printed = None
            if rows and owned and owned.get(qi):
                printed = page_stem(rows, owned[qi], q["no"])
            if not stem:
                if not printed:
                    no_printed.append((cid, q["no"]))
                continue
            reasons = [name for name, test in CHECKS if test(stem)]
            if reasons:
                items.append((cid, q["no"], stem, printed, reasons))

    lines.append("## 需要核对的题面（%d 条）" % len(items))
    lines.append("")
    current = None
    for cid, no, stem, printed, reasons in items:
        if cid != current:
            lines += ["", "### %s" % cid, ""]
            current = cid
        lines.append("- **第 %s 题** — %s" % (no, "；".join(reasons)))
        lines.append("  - 现在投出去的是：`%s`" % stem)
        if printed and printed != stem:
            lines.append("  - 印刷页上识别到的是：`%s`" % printed)
        lines.append("  - 改成：____________________")

    lines += ["", "## 页面上本来就没有印题面的题（%d 道，不要硬造）" % len(no_printed), "",
              "这些练习的原文页只有对话/访谈/剧本，题目印在学生的练习页上，",
              "我们手里没有那一页，所以讲评页上没有题干卡片。", ""]
    by_content = {}
    for cid, no in no_printed:
        by_content.setdefault(cid, []).append(str(no))
    for cid in sorted(by_content):
        lines.append("- %s：第 %s 题" % (cid, "、".join(by_content[cid])))

    lines += ["", "## 看起来像乱码、其实不是", "",
              "审查报告里说的「乱码」是终端编码问题：数据里存的是弯引号 ‘ “（U+2018 / U+201C），",
              "浏览器显示正常，不需要改。真正要改的是上面清单里的填空和粘字。", ""]

    no_crop = []
    for path in sorted(glob.glob(os.path.join(PUBLIC, "content", "*.json"))):
        if path.endswith("index.json"):
            continue
        with open(path, encoding="utf-8") as f:
            content = json.load(f)
        for q in content["questions"]:
            if not q.get("transcript"):
                no_crop.append((content["id"], q["no"]))
    lines += ["## 没有原文截图的题（%d 道）" % len(no_crop), "",
              "原文页上没有印这一题的原文行，讲评页会退回文字模式。", ""]
    for cid, no in no_crop:
        lines.append("- %s 第 %s 题" % (cid, no))
    lines.append("")

    path = os.path.join(OUT, "stems.md")
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines).rstrip() + "\n")
    print("写入 %s：%d 条待核对，%d 道无印刷题面" % (path, len(items), len(no_printed)))


if __name__ == "__main__":
    main()
