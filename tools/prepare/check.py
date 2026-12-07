import json
import sys

path = sys.argv[1] if len(sys.argv) > 1 else "public/content/lew-5b-ch2-b.json"
c = json.load(open(path, encoding="utf-8"))
print(c["id"], c["duration"], "题", len(c["questions"]))
for q in c["questions"]:
    words = [w for ln in q["lines"] for w in ln["words"] if "s" in w]
    text = " ".join(ln["text"] if "text" in ln else "" for ln in q["lines"])
    joined = " ".join(w["w"] for w in words)
    slow = sorted(((round(w["e"] - w["s"], 1), w["w"]) for w in words), reverse=True)[:2]
    print("\nQ%d %.1f-%.1f  words=%d  lines=%d  longest=%s"
          % (q["no"], q["from"], q["to"], len(words), len(q["lines"]), slow))
    print("   ", joined[:220])
