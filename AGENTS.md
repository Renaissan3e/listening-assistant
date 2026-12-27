# 听力助手 · 项目约定

课堂用的听力逐题讲评工具。读这份再动手。

## 定位（2026-12 调整）

- 课堂上老师已经在课件里带学生对完答案，回到网页只做**逐题精讲**。网页的核心是讲评页：音频切分（`from` / `beep` / `to`）与原文逐词时间戳是否精准对齐。
- **素材只走命令行 / agent 管线**：一学期更新一次内容，在项目里用 `tools/prepare/` 的脚本跑切分、OCR、强制对齐，再提交进 `public/`。网页不再提供浏览器导入 / 本地上传，也不再保留 `src/lib/import/`、`localStore.ts`、tesseract 前端资源。
- 讲评页是唯一的课堂播放页；原来的「练习」「答案」页和顶栏「练习 / 答案 / 讲评」三态开关已经删掉。每道题的音频留白在讲评页里用「题目 / 答题中」切换。讲评页是单栏（页头 + 原文舞台 + 底部操作条），不再展示题目页截图和题干卡；`public/sheet/` 仍由管线产出保留。

## 部署

- 线上：https://renaissan3e.github.io/listening-assistant/ （GitHub Pages，仓库**公开**）
- 公开仓库才能用免费 Pages；也就是说**教材音频对外可下载**，这是用户知情的取舍。
- **分支先行**：assistant 的任何改动（代码、内容 JSON、文档）都先提交到分支并 push 分支，**由用户确认后才合并进 `main`**。不要直接提交或推送 `main`。
- **`main` = 立刻上线生产**（合并进 `main` 就触发 Actions 构建，约 2 分钟，公开仓库 Actions 免费）。所以分支上也要**攒批**：本地改完、`npm run build` 通过、用本地 `serve.py` 点过一遍，再提给用户确认。
- 回滚：Revert 那一次提交再 push，或重跑旧的 Actions 运行。

## 网络

- `github.com:443` 直连会被 reset，git 必须走系统代理：`git config --global http.proxy http://127.0.0.1:7897`。
- 大包（>200 MB）一次推会被断，音频按教材分批提交。

## 本地服务

- `python tools/serve.py` → `http://127.0.0.1:8780`：把 `dist/` + `public/` 发出来，并带一个 `/api`（老的分支：命令行导入 / 校对 / 发布，页面已经不用它）。桌面快捷方式「听力助手备课」= `pythonw tools/serve.py --no-build --open`。
- 运行 `serve.py` 要用 Python 3.13（默认 3.14 缺 stable_whisper 等依赖，会在 import 时挂），见下面工具链说明。

## 内容制作

- **唯一路线：命令行 `tools/prepare/batch.py`**（加上后续校对 / 裁切 / 体检脚本），产出切点 + 原文行 + 词级时间戳，进仓库、给所有设备用。
- 一条练习 = 一个 mp3 + 一张原文截图 + 一张含答案的题目页截图（`public/sheet/` 仍作为备课输入 / 裁切管线的产物保留，讲评页不展示）。
- **`batch.py` 只产出切点、原文行和词级时间戳**，题干（`stem` / `options`）和原文裁切框（`transcript`）要再跑 `add_stems.py` / `add_regions.py` 才有。所以重新导入一条练习会把这两样丢掉、并且重跑对齐；只想改题干文字时，直接改 JSON 的 `stem` / `options` 并同步写进 `tools/prepare/fixes/<content-id>.txt` 更稳（`add_stems.py --only <内容 id 里的字符串>` 只处理一条练习）。
- **切段锚点是原文里印刷的 `(beep) (8-second pause)`**，和音频里的停顿一一对应。不要按 "Question N" 解析——题库里有播报+编号题、访谈、剧本三种格式，锚点法是唯一通用的。
- OCR 用 RapidOCR，整页切两块重叠识别再合并（整页偶尔漏行）。OCR 缓存键必须带目录：LEW/LEAP 有同名章节页（`5B-CH3-skills time.jpg`）。
- 校对稿 `tools/prepare/fixes/<content-id>.txt` 存在时优先于 OCR，格式见 `fixes.py`。
- **工具链要 Python 3.13**（`C:\Users\Yong Liu\AppData\Local\Programs\Python\Python313\python.exe`；没登记进 `py`，直接用全路径）。默认 `python` 是 3.14，上面没装 numpy / rapidocr，脚本会在 import 时就挂。
- JSON 里每道题的 `beep` 是**答题留白的起点**（题目念完、提示音响起的位置），`to` 是留白结束。讲评页「题目」播到 `beep` 就停；「答题中」整段播到 `to`（带答题留白）并在留白期显示倒计时。改切点或重新对齐时别把 `beep` 写成 `to`。
- `tools/prepare/` 里后加的脚本：
  - `fix_prelude.py` —— 处理「第一遍整篇不停顿、第二遍才念题目」的音频：把第一题的窗口从「第二遍开始」那句（`Now listen to the poem again…`）算起，删掉前面的前奏行。改完要重跑 `fix_regions.py`（裁切框变了），再把 `public/sw.js` 的 `DATA_VERSION` 提一级。
  - `fix_beeps.py` —— 从音频重算每道题的 `beep`（回到留白起点），并把落在留白里的词级时间戳退出留白（对齐片段截到 beep）。只改 JSON，不动切点和音频。`--dry` 只报告，`--no-align` 只重算 beep。
  - `fix_regions.py` —— 收紧每道题的原文裁切框，让它只框住本题印刷的那几行（旧的框会吃进相邻题）。`--dry` 只报告。
  - `lib_rows.py` —— 公共库：把 OCR 框归成"印刷行"并给出几何位置，整页对整条练习做一次对齐，供 `fix_regions.py` / `stem_checklist.py` 用。
  - `lib_covers.py` —— 公共库：从印刷指令行（`You now have 15 seconds to answer Questions 1 and 2.` / `Questions 1 to 3`）解析这道题覆盖的印刷题号，写成 `covers`。`batch.py` 导入时和 `add_stems.py` 都会调它。`WHOLE_EXERCISE` 是人工表：整篇原文只有一次留白、印刷页又不印题号（只写「30 seconds to write your answers」，题号在学生练习页上）时，题号只能人工给出，**新出现这种练习要在里面加一行**。
  - `stem_checklist.py` —— 列出题面里被 OCR 弄坏的行（填空被吞、选项挤成一行、单词粘连），生成待人工核对的草稿，不写数据。
  - `verify_data.py` —— 数据体检：段首是否落在语音上、`beep` 是否在 `to` 之前且留白是静音、有没有词时间戳伸进留白、裁切框是否重叠或出页。`--compare` 会和 HEAD 里的版本对比。改完内容 JSON 跑一遍，问题数应为 0。
  - `shrink_audio.py` —— 把 mp3 压到 64 kbps 单声道（约 3 MB / 条）。
- `tools/prepare/fixes-draft/` 是**待人工核对的草稿**（如 `stems.md`），不进 `fixes/`，不会被自动应用，也不进 `public/content/`。确认后的文字要人工写进 `tools/prepare/fixes/<content-id>.txt` 再重新导入。

## 数据

- 内容全部在仓库：`public/content/<id>.json`（切点 + 原文 + 词级时间戳），`public/content/index.json` 是索引。`loadIndex()` / `loadContent()` 只读这些静态文件。
- 每道题可能有 `covers`：**这道题覆盖的印刷题号数组**（如 `[1, 2, 3]`）。只有成组题的练习才有——一次答题留白覆盖好几道印刷题（印刷页写「answer Questions 1 and 2」）时，讲评页据此显示「第 1–3 题 / 共 7 题」，否则屏幕上的题号和学案上的对不上；没有这个字段的练习照旧显示「第 N 题」。解析见 `tools/prepare/lib_covers.py`。
- 音频：`public/audio/<id>.mp3`，80 MB（64 kbps 单声道）；站点启动时按文件缓存到 IndexedDB。
- 原文/题目截图：`public/source/<id>.jpg`、`public/sheet/<id>.jpg`（后者仍由管线产出 / 备课使用，讲评页不再展示题目页）。
- 不切音频文件，只存秒数；改切点只改 JSON。
- 路由：`#/` 素材库，`#/today` 备课室，`#/p/<id>/q/<n>` 讲评第 n 题。旧链接 `#/p/<id>` 和 `#/p/<id>/answers` 会被解析到讲评第 1 题。

## 浏览器侧

- **`public/sw.js` 的 `DATA` 必须和 `src/lib/api.ts` 的 `CONTENT_CACHE` 同名同版本**（现在都是 `listening-data-v6`）。service worker 接管之前，页面读到的内容 JSON 由 `api.ts` 写进同一个桶；两边不一致，断网时就会读不到或读到旧的。
- **改过 `public/content/*.json` 之后要把这个版本号提一级**（`sw.js` 的 `DATA_VERSION` + `api.ts` 的 `CONTENT_CACHE` 一起改）。不提版本的话，断网的机器会继续用旧桶里的 JSON；`sw.js` 的 `activate` 会把旧桶删掉。
- 下载速度：GitHub Pages 在国内约 0.2–0.4 MB/s，所以音频压到 64 kbps 单声道（`tools/prepare/shrink_audio.py`，267 → 80 MB）；备课室预下载 3 条并发；`useNextItem` 在当前这条缓存好后预取「下一条」。改这几处时别退回串行。
- 「下一条」优先按备课室排好的顺序（`listening.today.order.v1`）取清单里的下一条；当前条不在清单里、或已是清单最后一条时，退回素材库索引里的下一条。这样从素材库直接点「讲评」时底部也能接着切下一套练习。
- **讲评页（`src/pages/Review.tsx`）**：
  - 页头：`教材·单元 / 标题` + 题号键 + 右侧题数（「第 N 题 / 共 M 题」/ `covers` 覆盖的题号；整篇访谈时 pill 显示「整篇访谈」）。没有左栏题目页和题干卡。
  - **舞台单栏**：一张「听力原文」卡片，栏头有「逐词跟读 · 点词跳转」提示、缩放（适应宽度 / 1.5× / 2×，展开且有截图时显示）、收起/展开原文。展开时 `NowLine` 固定在顶部、原文截图在下面滚动；没有原文截图时用 `Transcript` 显示全文逐词高亮。收起时显示「盲听中」卡片 + 「展开原文」按钮（手机默认收起）。
  - **底部操作条两行**：第一行进度条 + 时间 + 答题倒计时（「答题中」在 `beep ≤ time < to` 的留白期显示「答题中 · 还剩 N 秒」，`Math.max(1, Math.floor(answerLeft))` 秒，词全部置灰；进度条在 `beep` 处画「答题」刻度）。第二行左「上一题 / 下一题」、中「题目 / 答题中」分段开关（`.phase-switch`）+ 大播放键 + 重播 + 有播报段时的「重听播报段」、右「下一条」。
  - 「题目」=`from → beep`，「答题中」=`from → to`；切换时只改终点、不重置播放头：播放中从「题目」切到「答题中」会继续越过 beep 播进留白，从「答题中」切回「题目」会在 beep 停住；`usePlayer.setStop()` 专门做这件事，别改回重新调用 `play()`。
  - 换题（或首次进入）才会把阶段重置为「题目」并对齐到本题起点；做题中阶段的切换不要触发 `questionRange` 的定位 effect。
  - **逐词跟读**：`NowLine` 固定在舞台顶部（截图滚动时它不动），显示当前句及前后词窗，当前词 `.now` 琥珀高亮、已播 `.done` 变灰，点词跳转、点「重听这句」重播整句（`playLine` 截到当前 `range.to`）。纯展示文字以截图为准，逐词时间戳来自 `lines[].words[].s/e`。
  - 截图自动跟随用 `src/lib/shotRows.ts` 的 `useShotFollow`（按印刷行检测 + 当前词滚动），原文缩放（适应宽度 / 1.5× / 2×）时仍然跟随；收起时传 `showText ? zoom : 0`，重新展开会立刻滚回当前词。`NowLine` 不参与截图滚动。
  - 交互：键盘 Space 播放/暂停（焦点在按钮上时不劫持），← → / 数字键换题；刷新恢复进度与原文显隐。
  - 手机（≤640px）允许整页滚动并给舞台保底高度；教室大屏即使被系统缩放压矮（宽 >640、高 ≤620）也仍整页不滚，用 `max-height: 560px` 的第二档紧凑尺寸把高度留给舞台，保证页头 + 舞台 + 操作条始终在一屏内、操作条常驻可见。
  - 讲评页只保留操作必需的东西：题干卡（印在题目页上，重复）、缓存标签、下载提示卡、键盘提示、题目页栏都删过了。加回来之前先想清楚它是不是每节课都要点。
- **素材库 / 备课室**（`Library.tsx` / `Today.tsx`）：卡片直接进 `#/p/<id>/q/1` 讲评；不再有「练习」「答案」入口，也没有「素材导入」页。

## 界面风格

- 与用户另一个站点 `daka-statistics`（打卡成绩统计）同一套语言：**蓝 `#2563eb` 主色、浅灰底 `#f1f4f9`、白卡片 + 1px `#e5e9f0` 边框 + 极轻阴影**，状态色走绿/琥珀/红，圆角 9（小件）/14（卡片）。
- chrome 的做法照 daka：**顶部白底吸顶导航**（48px，品牌蓝字，链接 8px 圆角、选中是浅蓝底蓝字），页面标题 22–30px（以前 44px 的展示体量已经收掉了）。顶栏只有「素材库 / 备课室」两个主导航，不再放三态模式开关。
- 分区标题（教材名、卡片标题）前面加 4px 蓝色小竖条，这是 daka 的签名，只用在**一级标题**上，不要层层都加。
- 字体用系统栈（与 daka 一致）；课文正文的文字版入口是 `.prose` / `.now-text`（衬线）。
- 会滚的页面（素材库 / 备课室）用 `html:has(.frame--page) { scrollbar-width: none }` 把滚动条藏掉：15px 的经典滚动条会把标题从 140 推到 133，页面就不落在同一条竖线上（滚轮 / 触屏 / 键盘照常滚，只是没有滚动条指示）。
- 页面淡入只动 `opacity`，不要加 `translateY`：位移会在动画那一帧把页面撑高 6px，课堂页会闪一下滚动条。
- 全部集中在 `src/index.css` 顶部的 token 里，改配色只动 `:root` 和暗色媒体查询，不要在组件里写死颜色。逐词高亮的 `.word.now` 用 `--highlight` / `--on-highlight`。

### 触屏与大屏

- 教室一体机是**触屏**，主要靠点：重要按钮必须一屏可见，不要指望快捷键。原则是**整页不滚**：课堂页 `.frame--app` 定高 `calc(100dvh - 48px)`，中间舞台单栏自己滚动，`.actionbar` 在它外面，永远贴在屏幕底部。
- 讲评页是**单栏**（`src/pages/Review.tsx`）：页头 + 一张「听力原文」舞台卡片 + 底部操作条，栏内滚动；没有左右分栏、没有可收成窄条的题目页。舞台收起时换成「盲听中」卡片 +「展开原文」按钮（手机默认收起）。
- 矮窗口（高度 ≤720px）在 `src/index.css` 里有一组紧凑尺寸（题号键、播放键、页头、`phase-switch`），改播放条高度时两边一起看。贴底操作条 `.actionbar` 分两行（进度行 + 按钮三组），矮窗也要一屏放下、触屏可点；`phase-switch` 高度 52px（矮窗 48px）。
- 讲评页没有顶栏三态开关；切换页面（素材库 / 备课室 / 讲评）靠 `<main key={pageKey}>` 的 200ms 淡入，换题号不重挂，音频不会断。`pageKey` 只看 `route.name + id`，所以同一条内容内换题不会触发淡入重挂。
- 页面切换别改成整页跳转式动画，`prefers-reduced-motion` 下动画已经全局关掉了。
