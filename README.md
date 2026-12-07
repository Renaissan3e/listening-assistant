# 听力讲评

课堂用的听力练习播放器：整段练习、逐题讲评、原文逐词跟读。

纯静态站，无后端。内容（切点、原文、词级时间戳）是 JSON，音频首次打开后缓存到本机，断网也能上课。

## 现在有什么

- **听力库**：LEW 5A/5B、LEAP 5A/5B 共 27 条练习，267 MB 音频，按教材/单元分组
- **听力库** → 今日清单 → 开始上课
- **练习模式**：整段播放，保留题干和 8 秒答题留白，进度条上标出每道题的起点
- **讲评模式**：点题号播这一段，原文逐词高亮，播完自动停
- 原文默认显示，可一键隐藏（先盲听）；支持触屏，也支持空格 / ← → / 数字键
- 音频整条缓存到 IndexedDB，`已缓存 · 断网可用` 时上课不依赖网络

同一套播放逻辑能吃三种原文格式：播报 + 编号题（Practice B）、访谈（Practice A）、剧本对白（CH1 B）。

## 开发

```bash
npm install
npm run dev
```

构建：`npm run build`，产物在 `dist/`（`base: './'`，可以直接放到任何子路径）。

## 目录

```
public/
  audio/                 8 条 mp3
  content/index.json     内容索引
  content/<id>.json      切点 + 原文 + 词级时间戳
src/
  pages/                 库 / 今日清单 / 练习 / 讲评
  components/            原文渲染、进度条
  lib/                   内容加载、音频缓存、播放器、今日清单
tools/prepare/
  batch.py               批量导入（配对 → OCR → 分段 → 对齐 → JSON）
  lib_ocr.py             RapidOCR + 空格修复 + 按印刷标记分段
  lib_seg.py             beep / 长停顿检测
  lib_align.py           stable-ts 强制对齐
```

## 内容格式

```jsonc
{
  "id": "lew-5b-ch2-b",
  "questions": [
    {
      "no": 1,
      "from": 71.7,          // 这一段从哪里播
      "to": 98.72,           // 播到哪里停（8 秒留白结束）
      "lines": [
        { "who": "Announcer", "kind": "speech",
          "words": [{ "w": "This", "s": 71.74, "e": 72.02 }] },
        { "who": "Narrator", "kind": "question", "words": [] }
      ]
    }
  ]
}
```

`who` 是原文里的说话人（Announcer / Narrator / Host / Mr Beagle…），`kind` 是 `speech` 或 `question`。
不切音频文件，只存秒数；改切点只改 JSON。

## 制作新内容

一条练习 = 一个 mp3 + 一张原文截图。批量导入：

```bash
python tools/prepare/batch.py \
  --audio-dir "<听力音频>/LEW 5B(CH1-3)" \
  --images-dir "<听力原文>/LEW 5B(CH1-3)" \
  --book "LEW 5B"
```

加 `--dry` 只做 OCR 和分段、不对齐，几秒钟一条，用来先看结构对不对。

### 三个锚点

1. **配对**：`5B-CH2 B.mp3` ↔ `5B-CH2-practice B.jpg`，按去掉 practice/空格/符号、去掉年级前缀后的名字配对。三种命名都能对上：`5B-CH2 B` / `Chapter6-A` / `Listening CH6-Practice 1`。
2. **分段**：原文里每道题后面都印着 `(beep) (8-second pause)`，音频里也有同样的 beep + 8 秒停顿。**在同一个锚点上切**，所以公告、短剧、访谈三种题型走同一套代码，不需要认识"Question 3"。
3. **对齐**：每个文本段对齐到它自己的音频窗口（上一段停顿时长的结束 → 这一段停顿结束），产出词级时间戳。

OCR 用 RapidOCR，整页按两块重叠切分后再合并（整页识别时偶尔会漏掉一行）。它经常丢词间空格（`blackenthecirclenexttothebest`），所以长词会用词频模型重新切开。

### 已经灌进去的

| 教材 | 条数 | 备注 |
|---|---|---|
| LEW 5A | 3 | CH6 |
| LEW 5B | 9 | CH1–CH3，全部一次通过 |
| LEAP 5A | 6 | CH6–CH7，Skills Time 用了校对稿 |
| LEAP 5B | 9 | CH1–CH3，Skills Time 用了校对稿 |

共 27 条 / 267 MB。LEAP `CH6 Practice 1` 整条只有一个 30 秒长停顿，导入后是 1 段，只能整条播——音频本身没有分题留白。

### 5B 这一轮的实测

| 练习 | 段 / 停顿 | 结果 |
|---|---|---|
| CH1 Practice A / B / Skills | 6/6 · 8/8 · 6/6 | 一次通过 |
| CH2 Practice A / B / Skills | 8/8 · 8/8 · 6/6 | 一次通过 |
| CH3 Practice A / Skills | 7/7 · 3/3 | 一次通过 |
| CH3 Practice B | 7/8 | 补了漏掉的停顿标记后导入 |

合计 9/9。

### 校对：改文本，不改代码

导入失败的页（比如少了一个印刷标记）用本地备课台修：

```bash
python tools/prepare/studio.py \
  --audio-dir "<听力音频>/LEW 5B(CH1-3)" \
  --images-dir "<听力原文>/LEW 5B(CH1-3)" \
  --book "LEW 5B"
```

打开 `http://127.0.0.1:8770`，左边选练习，右边改原文，`保存并导入` 会重跑这一条。

校对稿存在 `tools/prepare/fixes/<练习>.txt`，格式就是原文本身：

```
[intro]
Mrs Stone is reading a poem to the class. ...

[segment 1]
Mrs Stone: 'Mum,' said Joe one day before school ...
Narrator: Question 1: What is Joe's problem?
```

`[segment n]` 一个对应一次答题停顿；`说话人: 正文` 决定左侧标签；没有标签的行接上一位说话人。
只要这个文件存在，导入就**跳过 OCR** 直接用它——所以修一次就永久生效。

### 已知限制

- 印刷标记漏一个，那一条就会失败（报"印刷标记 7 个 / 音频停顿 8 个"），需要人工补一行。目前 9 条里 CH3 B 是这种情况。
- OCR 偶尔漏词、漏标点，或把 `you can!` 读成 `you can l`；导入不会失败，但原文会有点小瑕疵。整页会先用两块重叠切片识别，漏行概率已经降下来。
- 题目里的填空（`____`）会被 OCR 吞掉，显示成 `you can.`。
- 逐词时间戳不受 OCR 错词影响：对齐是按顺序把词铺到音频上，个别词错了只是那个词的框位置偏一点。

## 部署到 GitHub Pages

`.github/workflows/deploy.yml` 已配置：推到 `main` 后自动构建并发布。

**GitHub Pages 在免费账号上只支持公开仓库**，而教材音频不宜公开，所以仓库是私有的，Pages 需要 Pro（$4/月）或改用 Netlify / Cloudflare Pages 从私有仓库构建。

首次需要在仓库 Settings → Pages 里把 Source 选为 **GitHub Actions**。

### 当前这两个环境问题

1. 这台机器 `git push` 到 github.com:443 经常连不上（网页和 `api.github.com` 正常），267 MB 的音频提交推不上去。
2. 没有可用的 Netlify 凭据，MCP 的代理部署返回 500/404。

替代方案，按省事程度排：

- **本地整包**：`npm run build`，把 `dist/` 压成 zip 放网盘，同事解压后用任意静态服务器打开（`npx serve dist`）。零上传、断网可用。
- **Netlify CLI**：`npx netlify-cli login` 授权一次，再 `npx netlify-cli deploy --prod --dir=dist`。
- **GitHub Pro + Pages**：升级后私有仓库也能发 Pages，前提是 git push 能通。
- **音频换托管**：音频放对象存储（R2/OSS），仓库只留 JSON，推送量会降到几 MB。

注意仓库体积：现在音频约 7 MB/条，一学期几十条会接近 GitHub 的 1 GB 仓库上限。删旧学期素材不会缩小历史，届时要换对象存储（R2 / 学校服务器），前端只需要改 `content/<id>.json` 里的 `audio` 字段。
