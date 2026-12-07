# fixes-draft

人核对用的草稿，**不要**当成校对稿用。

- `stems.md` — `python tools/prepare/stem_checklist.py` 生成：题面里被 OCR 弄坏的行
  （填空被吞、选项挤成一行、单词粘连），以及页面上本来就没有印题面的题。
- `stems-corrected.md` — 对着 `public/source/<id>.jpg` 逐条核对 `stems.md` 的 35 条之后，
  写下的建议正文（每条带印刷页依据），以及新补的 7 条题干 + 2 道题选项的音频比对结果。
  同样是草稿，数据里一个字都没改。

确认之后怎么做：

1. 把改好的那一行写进 `tools/prepare/fixes/<content-id>.txt` 对应的 `[segment N]`
   （Narrator 读题的那一行）。
2. 重新导入这一条练习（备课室 → 校对 → 重新导入，或 `python tools/prepare/batch.py …`）。
3. 再跑一次 `stem_checklist.py`，这一条应该从清单里消失。

草稿里的东西没有进过 `public/content/`，所以清单和线上数据是分开的。
