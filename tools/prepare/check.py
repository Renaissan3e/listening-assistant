import json
import sys

c = json.load(open("public/content/lew-5b-ch2-b.json", encoding="utf-8"))
for q in c["questions"]:
    ws = [w for ln in q["lines"] for w in ln["words"] if "s" in w]
    miss = [w["w"] for ln in q["lines"] for w in ln["words"]
            if "s" not in w and not w.get("blank")]
    bad = [(a["w"], a["s"], b["w"], b["s"]) for a, b in zip(ws, ws[1:]) if b["s"] < a["s"] - 0.01]
    print("Q%2d win %6.1f-%6.1f words %3d first %s@%.2f last %s@%.2f beep %.2f missing %s nonmono %d"
          % (q["no"], q["from"], q["to"], len(ws), ws[0]["w"], ws[0]["s"],
             ws[-1]["w"], ws[-1]["e"], q["beep"], miss, len(bad)))

print()
q1 = c["questions"][0]
for ln in q1["lines"]:
    print(ln["who"], ln["kind"])
    print("  " + " ".join("%s[%s]" % (w["w"], w.get("s")) for w in ln["words"]))
