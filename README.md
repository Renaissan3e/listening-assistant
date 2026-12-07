# 听力讲评

课堂用的听力练习播放器：整段练习、逐题讲评、原文逐词跟读。

纯静态站，无后端。内容（切点、原文、词级时间戳）是 JSON，音频首次打开后缓存到本机，断网也能上课。

## 现在有什么

- **听力库** → 今日清单 → 开始上课
- **练习模式**：整段播放，保留题干和 8 秒答题留白，进度条上标出每道题的起点
- **讲评模式**：点题号播这一题（播报段 + 题干 + 停顿），原文逐词高亮，播完自动停
- **重听播报段**：Q2 / Q6 / Q8 与前一题共用播报段，可单独重播那一段
- 原文默认显示，可一键隐藏（先盲听）；支持触屏，也支持空格 / ← → / 数字键
- 音频整条缓存到 IndexedDB，`已缓存 · 断网可用` 时上课不依赖网络

## 开发

```bash
npm install
npm run dev
```

构建：`npm run build`，产物在 `dist/`（`base: './'`，可以直接放到任何子路径）。

## 目录

```
public/
  audio/                 音频（当前只有 5B-CH2 B）
  content/index.json     内容索引
  content/<id>.json      切点 + 原文 + 词级时间戳
src/
  pages/                 库 / 今日清单 / 练习 / 讲评
  components/            原文渲染、进度条
  lib/                   内容加载、音频缓存、播放器、今日清单
tools/prepare/
  build_content.py       已知原文 → 强制对齐 → content JSON
```

## 内容格式

```jsonc
{
  "id": "lew-5b-ch2-b",
  "questions": [
    {
      "no": 1,
      "from": 71.0,          // 这一题从哪里播（段落开头 / 题干开头）
      "to": 98.72,           // 播到哪里停（8 秒留白结束）
      "passage": { "from": 71.0, "to": 105.14, "standalone": false, "has": true },
      "lines": [
        { "who": "announcer", "kind": "passage", "words": [{ "w": "This", "s": 71.74, "e": 72.02 }] },
        { "who": "narrator", "kind": "question", "words": [{ "w": "Question", "s": 86.14, "e": 86.44 }] }
      ]
    }
  ]
}
```

不切音频文件，只存秒数；改切点只改 JSON。

## 制作新内容

```bash
python tools/prepare/build_content.py
```

脚本里写着这条练习的原文和 8 个切点，需要 python 3.13 + `stable-ts`、`torch`（CPU 即可）和 `ffmpeg`。

切点靠两件事定位：`ffmpeg silencedetect` 找 ≥6.5 秒的长停顿，再检测 1kHz 提示音定位每题的结束点。

**时间轴必须用「已知原文 → 强制对齐」，不能先转写再对文本。** whisper small.en 会整段漏掉题干（实测），但对齐只要知道每个词落在第几秒，原文本来就确定，漏听不影响结果。

## 部署到 GitHub Pages

`.github/workflows/deploy.yml` 已配置：推到 `main` 后自动构建并发布。

首次需要在仓库 Settings → Pages 里把 Source 选为 **GitHub Actions**。

注意仓库体积：现在音频约 7 MB/条，一学期几十条会接近 GitHub 的 1 GB 仓库上限。删旧学期素材不会缩小历史，届时要换对象存储（R2 / 学校服务器），前端只需要改 `content/<id>.json` 里的 `audio` 字段。
