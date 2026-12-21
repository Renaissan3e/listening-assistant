# 听力助手

课堂用的听力逐题讲评工具：老师在课件里带学生对完答案后，回到网页按题精讲。纯静态站，无后端；内容（切点、原文、词级时间戳）是 JSON，音频首次打开后缓存到本机，断网也能上课。

## 现在有什么

- **素材库**：LEW 5A/5B、LEAP 5A/5B 共 27 条练习，80 MB 音频（64 kbps 单声道），按教材/单元分组，卡片直接进「讲评」
- **备课室**：今天的清单，排序、移出、预下载全部音频，一键开始讲评
- **讲评页（核心）**：
  - 页头：教材·单元 / 标题、题号键、右侧题数（「第 N 题 / 共 M 题」或 covers 覆盖的题号；整篇访谈时显示「整篇访谈」）
  - **舞台（单栏）**：一张「听力原文」卡片，栏头有「逐词跟读 · 点词跳转」提示、缩放（适应宽度 / 1.5× / 2×，展开且有截图时显示）、收起/展开原文。展开时顶部固定逐词跟读条，原文截图在下面跟随当前词滚动（没有截图时用全文逐词高亮）；收起后显示「盲听中」卡片和「展开原文」按钮（手机默认收起）
  - **逐词跟读条**：显示当前句及前后词窗与「正在播 / 接下来 / 答题中」状态，当前词琥珀高亮、已播词变灰；点词跳转，点「重听这句」重播整句
  - **底部操作条**：第一行进度条 + 时间 + 答题倒计时（「答题中」留白期显示「还剩 N 秒」，进度条标出答题起点）；第二行左「上一题 / 下一题」、中「题目 / 答题中」分段开关 + 大播放键 + 重播 + 有播报段时的「重听播报段」、右下一条（≤1200px 播放组独占一行，手机堆叠）
  - **题目 / 答题中**切换：「题目」播 `from → beep`，到提示音（`beep`）停；「答题中」连 8 秒答题留白一起播到 `to`。播放中切换只改终点、不重置播放头：从「题目」切到「答题中」会继续播进留白，切回「题目」会在提示音停住
  - 键盘：Space 播放/暂停（焦点在按钮上时不劫持），← → 和数字键换题；刷新后恢复进度与原文显隐
  - 讲评页不再展示题目页截图；`public/sheet/` 仍作为备课输入 / 裁切管线的产物保留
  - 音频整条缓存到 IndexedDB，断网也能用
- 不再有「素材导入」页 / 本地上传 / 浏览器 OCR：素材只通过项目里的命令行管线制作并提交进 `public/`（见下）。

同一套播放逻辑能吃三种原文格式：播报 + 编号题（Practice B）、访谈（Practice A）、剧本对白（CH1 B）。

## 开发

```bash
npm install
npm run dev      # 纯前端，5174
```

上课/备课用同一个入口（要用 Python 3.13，默认 3.14 缺依赖）：

```bash
"C:\Users\Yong Liu\AppData\Local\Programs\Python\Python313\python.exe" tools/serve.py     # http://127.0.0.1:8780
```

它只是把 `dist/` 和 `public/` 一起发出来（`--no-build` 跳过构建），页面本身不需要任何后端。老的 `/api`（命令行导入 / 校对 / 发布）还在，但页面已经不用它。

### 页面

- **素材库**（`#/`）：按教材 / 章节分层，卡片上「加入备课室」或直接「讲评」
- **备课室**（`#/today`）：今天的清单，排序、移出、预下载全部音频、一键开始讲评
- **讲评**（`#/p/<id>/q/<n>`）：唯一的课堂播放页；旧链接 `#/p/<id>`、`#/p/<id>/answers` 会落到第 1 题

构建：`npm run build`，产物在 `dist/`（`base: './'`，可以直接放到任何子路径）。

## 目录

```
public/
  audio/                 27 条 mp3
  content/index.json     内容索引
  content/<id>.json      切点 + 原文 + 词级时间戳
  source/                原文截图
  sheet/                 含答案的题目页截图（备课输入 / 裁切管线用，讲评页不展示）
src/
  pages/                 素材库 / 备课室 / 讲评
  components/            NowLine（逐词跟读条）、Transcript（无截图时的全文）、Progress、Icon
  lib/                   内容加载、音频缓存、播放器、今日清单、原文截图跟随
tools/prepare/
  batch.py               命令行批量导入（配对 → OCR → 分段 → 对齐 → JSON）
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
      "beep": 90.6,          // 答题留白起点（题目念完、提示音响起）
      "to": 98.72,           // 播到哪里停（答题留白结束）
      "transcript": { "image": "source/lew-5b-ch2-b.jpg", "top": 0, "bottom": 100, "width": 100, "height": 100 },
      "lines": [
        { "who": "Announcer", "kind": "speech",
          "words": [{ "w": "This", "s": 71.74, "e": 72.02 }] },
        { "who": "Narrator", "kind": "question", "words": [] }
      ]
    }
  ]
}
```

`who` 是原文里的说话人（Announcer / Narrator / Host / Mr Beagle…），`kind` 是 `speech`、`question` 或 `passage`。不切音频文件，只存秒数；改切点只改 JSON。

讲评页「题目」播 `from → beep`，「答题中」播 `from → to`；逐词高亮用 `lines[].words[].s/e`。改过 `public/content/*.json` 后记得把 `public/sw.js` 的 `DATA_VERSION` 和 `src/lib/api.ts` 的 `CONTENT_CACHE` 一起提一级。

## 制作新内容

一条练习 = 一个 mp3 + 一张原文截图 + 一张含答案的题目页截图，全部在项目里用命令行 / agent 管线制作（题目页截图仍保留作备课输入 / 裁切，讲评页不再展示）：

```bash
python tools/prepare/batch.py \
  --audio-dir "<听力音频>/LEW 5B(CH1-3)" \
  --images-dir "<听力原文>/LEW 5B(CH1-3)" \
  --book "LEW 5B"
```

加 `--dry` 只做 OCR 和分段、不对齐，几秒钟一条，用来先看结构对不对。之后按需跑 `add_stems.py`（题干）、`add_regions.py`（原文裁切框）、`verify_data.py`（数据体检，问题数应为 0）。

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

共 27 条 / 80 MB（64 kbps 单声道）。LEAP `CH6 Practice 1` 整条只有一个 30 秒长停顿，导入后是 1 段，只能整条播——音频本身没有分题留白。

### 校对：改文本，不改代码

校对稿存在 `tools/prepare/fixes/<id>.txt`，格式就是原文本身：

```
[intro]
Mrs Stone is reading a poem to the class. ...

[segment 1]
Mrs Stone: 'Mum,' said Joe one day before school ...
Narrator: Question 1: What is Joe's problem?
```

`[segment n]` 一个对应一次答题停顿；`说话人: 正文` 决定左侧标签；没有标签的行接上一位说话人。只要这个文件存在，导入就**跳过 OCR** 直接用它——所以修一次就永久生效。只想改题干/选项时，也可以直接改 `public/content/<id>.json` 的 `stem` / `options` 并同步写进校对稿。

### 已知限制

- 印刷标记漏一个，那一条就会失败（报"印刷标记 7 个 / 音频停顿 8 个"），需要人工补一行。目前 9 条里 CH3 B 是这种情况。
- OCR 偶尔漏词、漏标点，或把 `you can!` 读成 `you can l`；导入不会失败，但原文截图上的字仍是准的，逐词高亮条的文字可能有点小瑕疵。
- 题目里的填空（`____`）会被 OCR 吞掉，显示成 `you can.`。
- 逐词时间戳不受 OCR 错词影响：对齐是按顺序把词铺到音频上，个别词错了只是那个词的框位置偏一点。

## 部署

线上：**https://renaissan3e.github.io/listening-assistant/**

仓库是公开的（GitHub Pages 免费版只支持公开仓库），也就是说教材音频对外可下载——这是为了省掉托管费用的取舍。

`.github/workflows/deploy.yml` 会在每次 push 到 `main` 后自动构建发布，大约 2 分钟（公开仓库的 Actions 额度不收费）。首次已经在仓库 Settings → Pages 里把 Source 设成 **GitHub Actions**，无需再动。

### 网络

`github.com:443` 直连会被 reset，git 必须走系统代理（已写入全局配置）：

```bash
git config --global http.proxy http://127.0.0.1:7897
```

### 发布流程

分工：**assistant 改代码、改内容 JSON、改文档，一律先提交到分支并 push，等用户确认后再合并 `main`**；合并进 `main` 才上线。

生产内容（`public/content/`、`public/audio/`、`public/source/`、`public/sheet/`）都是仓库里的文件，只走「分支 → 确认 → 合并 `main`」这一条路；没有浏览器本机导入，也没有 GitHub token 写入。

### 教室里的下载速度

- 音频统一 64 kbps 单声道（`tools/prepare/shrink_audio.py`），一条练习约 3 MB；切点和时间戳是秒数，重编码不动 JSON。
- 备课室「预下载全部音频」3 条并发，标题下方显示还要下多少 MB。
- 讲评页会在当前这条已经缓存后，悄悄预取「下一条」的音频，讲到下一条时不用等。
- 已经缓存过的机器继续用本机那份（不强制重新下载），新机器才拿到小的文件。

**给教室一体机做一次准备**（之后上课完全不依赖网络）：

1. 在那台机器上打开站点的「备课室」，把要用的练习排进清单，点一次「预下载全部音频」；
2. 缓存按浏览器分开存：换浏览器、清浏览器数据、用无痕窗口都会丢，需要重新准备一次。

### 体积

音频现在 80 MB（约 3 MB/条，64 kbps 单声道），GitHub 仓库上限是 1 GB，一学期几十条会靠近。删旧学期素材不会缩小 git 历史，届时要换对象存储（R2 / 学校服务器），前端只需要改 `content/<id>.json` 里的 `audio` 字段。
