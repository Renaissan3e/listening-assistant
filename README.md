# 听力助手

课堂用的听力练习播放器：整段练习、核对答案、逐题讲评。

纯静态站，无后端。内容（切点、原文、词级时间戳）是 JSON，音频首次打开后缓存到本机，断网也能上课。

这台设备自己导入的练习（「素材导入」页）不进仓库、不上传：音频和截图存在浏览器的 IndexedDB 里，
和线上那 27 条混在同一个素材库里（同 id 时本机版本优先）。

## 现在有什么

- **听力库**：LEW 5A/5B、LEAP 5A/5B 共 27 条练习，80 MB 音频（64 kbps 单声道），按教材/单元分组
- **听力库** → 今日清单 → 开始上课
- **练习模式**：整段播放，保留题干和 8 秒答题留白，进度条上标出每道题的起点
- **讲评模式**：点题号播这一段，原文逐词高亮，播完自动停
- 原文默认显示，可一键隐藏（先盲听）；支持触屏，也支持空格 / ← → / 数字键
- 音频整条缓存到 IndexedDB，`已缓存 · 断网可用` 时上课不依赖网络
- **素材导入**：浏览器里整批导入（音频 + 原文截图 + 答案截图），不需要本机服务

同一套播放逻辑能吃三种原文格式：播报 + 编号题（Practice B）、访谈（Practice A）、剧本对白（CH1 B）。

## 开发

```bash
npm install
npm run dev      # 纯前端，5174
```

上课/备课用同一个入口：

```bash
python tools/serve.py     # http://127.0.0.1:8780
```

它只是把 `dist/` 和 `public/` 一起发出来（`--no-build` 跳过构建），页面本身不需要任何后端。
`/api`（导入 / 校对 / 发布）仍然在，但新导入不再走它——见下面「浏览器批量导入」。

### 四个页面

- **素材库**：按教材 / 章节分层，卡片右上角 `＋` 加入备课清单；本机导入的带「本机」标记
- **备课室**：今天的清单，排序、移出、一键开始上课
- **素材导入**：浏览器里整批导入，导入的练习只存本机
- 练习 / 答案 / 讲评：同一条内容的三种模式

### 浏览器批量导入（本机素材）

「素材导入」页三个投放区分别拖入 **听力音频**、**原文截图**、**答案截图**，一次可以拖一整批：

1. **配对**：文件名按 `batch.py` 同一套规则规范化后配对（都能对上：`5B-CH2 A` / `Chapter6-A` / `Listening CH6-Practice 1`）。
2. **切点**：浏览器解码音频算 20 ms RMS，6 秒以上的静音就是一次答题留白，`beep` = 留白起点、`to` = 留白结束，和 `lib_seg.py` 的结果一致。
3. **原文分段**：tesseract.js 现场 OCR（模型自带在 `public/tesseract/`，第一次用会下载约 5 MB），锚点还是印刷的 `(beep) (8-second pause)`，按标记把原文切成每题一块。
   `npm run ocr:assets` 会把 worker / wasm core 从 `node_modules` 重新拷到这里（升级 tesseract.js 后要跑）。
4. **对不上就不硬切**：标记数和音频留白数不一致时，这条用整页原文并标「待核对」，不会切掉真正的原文。
5. **第 1 题起点**：不做强制对齐就没法算准（前面常有开场音乐和讲解）。导入时按后面几题的语速估一个（偏早，宁多带一点前奏），
   本机素材列表里还有一条整段响度波形：点一下就能把起点挪过去，也可以「试听」听到正文后点「用当前位置」再保存。

存进去的是 `Content` JSON（没有词级时间戳，`lines` 为空，讲评页照常显示原文截图）加三个 Blob，
都在 IndexedDB `listening-local` 里；同一 id 重新导入会覆盖这台设备上的那一份，删除也只删本机。
换设备、清浏览器数据后要重新导入；线上那 27 条不受影响。

### 老的本机服务（可选，已不是导入的必经之路）

```bash
python tools/serve.py --no-build --open     # 桌面快捷方式「听力助手备课」就是这条
```

`tools/install_launcher.py` 注册过 `la-prep://` 协议（HKCU，不需要管理员），页面里已经不再用它了。

构建：`npm run build`，产物在 `dist/`（`base: './'`，可以直接放到任何子路径）。

## 目录

```
public/
  audio/                 8 条 mp3
  content/index.json     内容索引
  content/<id>.json      切点 + 原文 + 词级时间戳
  tesseract/             浏览器 OCR 用的 worker + 语言模型（自托管，约 11 MB）
src/
  pages/                 库 / 今日清单 / 练习 / 答案 / 讲评 / 素材导入
  components/            原文渲染、进度条
  lib/                   内容加载、音频缓存、播放器、今日清单
  lib/import/            浏览器导入：配对、切点、OCR、分段、生成 JSON
  lib/localStore.ts      本机素材（IndexedDB listening-local）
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

本机导入的练习没有词级时间戳，`lines` 是空数组：讲评页只显示原文截图的裁切块，不做逐词高亮。

## 制作新内容

一条练习 = 一个 mp3 + 一张原文截图（+ 一张含答案的题目页截图）。两种做法：

- **自己要用的**：在网站上「素材导入」整批拖进去，只存这一台设备，见上面「浏览器批量导入」。
- **要进仓库、给所有设备用的**：命令行批量导入。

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

共 27 条 / 80 MB（64 kbps 单声道）。LEAP `CH6 Practice 1` 整条只有一个 30 秒长停顿，导入后是 1 段，只能整条播——音频本身没有分题留白。

### 5B 这一轮的实测

| 练习 | 段 / 停顿 | 结果 |
|---|---|---|
| CH1 Practice A / B / Skills | 6/6 · 8/8 · 6/6 | 一次通过 |
| CH2 Practice A / B / Skills | 8/8 · 8/8 · 6/6 | 一次通过 |
| CH3 Practice A / Skills | 7/7 · 3/3 | 一次通过 |
| CH3 Practice B | 7/8 | 补了漏掉的停顿标记后导入 |

合计 9/9。

### 校对：改文本，不改代码

校对就是改 `tools/prepare/fixes/<id>.txt`（命令行导入用），或者直接改 `public/content/<id>.json` 里的
`stem` / `options`。浏览器导入不做文本校对——它只把原文截图按题切开，原文仍然是图片。

校对稿存在 `tools/prepare/fixes/<id>.txt`，格式就是原文本身：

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

- 印刷标记漏一个，那一条就会失败（报"印刷标记 7 个 / 音频停顿 8 个"），需要人工补一行。目前 9 条里 CH3 B 是这种情况。浏览器导入遇到这种不一致会改用整页原文并标「待核对」。
- OCR 偶尔漏词、漏标点，或把 `you can!` 读成 `you can l`；导入不会失败，但原文会有点小瑕疵。整页会先用两块重叠切片识别，漏行概率已经降下来。
- 题目里的填空（`____`）会被 OCR 吞掉，显示成 `you can.`。
- 逐词时间戳不受 OCR 错词影响：对齐是按顺序把词铺到音频上，个别词错了只是那个词的框位置偏一点。
- 浏览器导入不产生词级时间戳，也没有题干文字（讲评只看截图）；第 1 题起点要人工听一次。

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

分工：**我（assistant）改代码、改内容 JSON、改文档，一律先提交到分支并 push，等用户确认后再合并 `main`**；合并进 `main` 才上线。

生产内容（`public/content/`、`public/audio/`）是仓库里的文件，只走「分支 → 确认 → 合并 `main`」这一条路：
页面上的新导入只进本机 IndexedDB，不会 commit，也不需要 GitHub token。

要长期留在站点上、让别的设备也能用，才用命令行把 PNG/MP3 放进 `public/` 并重新生成 JSON：

```bash
python tools/prepare/batch.py --audio-dir ... --images-dir ... --book "LEW 5B"
```

### 教室里的下载速度

- 音频统一 64 kbps 单声道（`python tools/prepare/shrink_audio.py`），一条练习约 3 MB；切点和时间戳是秒数，重编码不动 JSON。
- 备课室「预下载全部音频」3 条并发，标题下方显示还要下多少 MB。
- 练习 / 答案 / 讲评页会在当前这条已经缓存后，悄悄预取「下一条」的音频，讲到下一条时不用等。
- 已经缓存过的机器继续用本机那份（不强制重新下载），新机器才拿到小的文件。

**给教室一体机做一次准备**（之后上课完全不依赖网络）：

1. 在那台机器上打开站点的「备课室」，把要用的练习排进清单，点一次「预下载全部音频」；
2. 或者用 U 盘把 mp3 拖进「素材导入」，音频只存本机，一个字节都不下载；
3. 缓存按浏览器分开存：换浏览器、清浏览器数据、用无痕窗口都会丢，需要重新准备一次。

### 体积

音频现在 80 MB（约 3 MB/条，64 kbps 单声道），GitHub 仓库上限是 1 GB，一学期几十条会靠近。删旧学期素材不会缩小 git 历史，届时要换对象存储（R2 / 学校服务器），前端只需要改 `content/<id>.json` 里的 `audio` 字段。

另外 `public/tesseract/` 有约 11.5 MB（worker + 4 个 wasm core 变体 + `eng.traineddata`），是浏览器 OCR 的自托管资源，跟着 `dist/` 一起发布。
本机导入的音频不进仓库，也不占 Pages 体积——只占那台设备的浏览器存储。
