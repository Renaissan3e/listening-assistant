# 听力助手 · 项目约定

课堂用的听力练习播放器 + 备课工具。读这份再动手。

## 部署

- 线上：https://renaissan3e.github.io/listening-assistant/ （GitHub Pages，仓库**公开**）
- 公开仓库才能用免费 Pages；也就是说**教材音频对外可下载**，这是用户知情的取舍。
- **分支先行**：assistant 的任何改动（代码、内容 JSON、文档）都先提交到分支并 push 分支，**由用户确认后才合并进 `main`**。不要直接提交或推送 `main`。
- **`main` = 立刻上线生产**（合并进 `main` 就触发 Actions 构建，约 2 分钟，公开仓库 Actions 免费）。所以分支上也要**攒批**：本地改完、`npm run build` 通过、用本地 `serve.py` 点过一遍，再提给用户确认。
- 回滚：Revert 那一次提交再 push，或重跑旧的 Actions 运行。
- 「素材导入」页的新导入**只存本机**（IndexedDB），不 commit、不 push，也不进 `public/`；所以它不受「分支先行」约束。

## 网络

- `github.com:443` 直连会被 reset，git 必须走系统代理：`git config --global http.proxy http://127.0.0.1:7897`。
- 大包（>200 MB）一次推会被断，音频按教材分批提交。

## 本地服务

- `python tools/serve.py` → `http://127.0.0.1:8780`：把 `dist/` + `public/` 发出来，并带一个 `/api`（老的分支：命令行导入 / 校对 / 发布）。**网站已经不用这个 `/api` 了**，导入改在浏览器里做。
- 桌面快捷方式「听力助手备课」= `pythonw tools/serve.py --no-build --open`。
- `tools/install_launcher.py` 注册的 `la-prep://` 协议还在（HKCU，无需管理员），但页面上已经没有启动按钮了。

## 内容制作

- **两条导入路线**：
  - **浏览器「素材导入」**（`src/lib/import/` + `src/lib/localStore.ts`）：一学期整批拖进去，只存这一台设备。音频用 Web Audio 解码算切点，原文用 tesseract.js 现场 OCR 切段，答案截图整页显示。**不产生词级时间戳**（`lines: []`），也没有题干文字。
  - **命令行 `tools/prepare/batch.py`**：进仓库、给所有设备用的内容。产出切点 + 原文行 + 词级时间戳。
- 一条练习 = 一个 mp3 + 一张原文截图（浏览器导入再加一张含答案的题目页截图）。
- **`batch.py` 只产出切点、原文行和词级时间戳**，题干（`stem` / `options`）和原文裁切框（`transcript`）要再跑 `add_stems.py` / `add_regions.py` 才有。所以重新导入一条练习会把这两样丢掉、并且重跑对齐；只想改题干文字时，直接改 JSON 的 `stem` / `options` 并同步写进 `tools/prepare/fixes/<content-id>.txt` 更稳（`add_stems.py --only <内容 id 里的字符串>` 只处理一条练习）。
- **切段锚点是原文里印刷的 `(beep) (8-second pause)`**，和音频里的停顿一一对应。不要按 "Question N" 解析——题库里有播报+编号题、访谈、剧本三种格式，锚点法是唯一通用的。
- OCR 用 RapidOCR，整页切两块重叠识别再合并（整页偶尔漏行）。OCR 缓存键必须带目录：LEW/LEAP 有同名章节页（`5B-CH3-skills time.jpg`）。
- 校对稿 `tools/prepare/fixes/<content-id>.txt` 存在时优先于 OCR，格式见 `fixes.py`。
- **工具链要 Python 3.13**（`C:\Users\Yong Liu\AppData\Local\Programs\Python\Python313\python.exe`；没登记进 `py`，直接用全路径）。默认 `python` 是 3.14，上面没装 numpy / rapidocr，脚本会在 import 时就挂。
- JSON 里每道题的 `beep` 是**答题留白的起点**（题目念完、提示音响起的位置），`to` 是留白结束。**讲评模式播到 `beep` 就停**，**练习模式整段播到 `to`（带 8 秒留白）**。改切点或重新对齐时别把 `beep` 写成 `to`。
- `tools/prepare/` 里后加的脚本：
  - `fix_prelude.py` —— 处理「第一遍整篇不停顿、第二遍才念题目」的音频：把第一题的窗口从「第二遍开始」那句（`Now listen to the poem again…`）算起，删掉前面的前奏行。改完要重跑 `fix_regions.py`（裁切框变了），再把 `public/sw.js` 的 `DATA_VERSION` 提一级。
  - `fix_beeps.py` —— 从音频重算每道题的 `beep`（回到留白起点），并把落在留白里的词级时间戳退出留白（对齐片段截到 beep）。只改 JSON，不动切点和音频。`--dry` 只报告，`--no-align` 只重算 beep。
  - `fix_regions.py` —— 收紧每道题的原文裁切框，让它只框住本题印刷的那几行（旧的框会吃进相邻题）。`--dry` 只报告。
  - `lib_rows.py` —— 公共库：把 OCR 框归成"印刷行"并给出几何位置，整页对整条练习做一次对齐，供 `fix_regions.py` / `stem_checklist.py` 用。
  - `lib_covers.py` —— 公共库：从印刷指令行（`You now have 15 seconds to answer Questions 1 and 2.` / `Questions 1 to 3`）解析这道题覆盖的印刷题号，写成 `covers`。`batch.py` 导入时和 `add_stems.py` 都会调它。`WHOLE_EXERCISE` 是人工表：整篇原文只有一次留白、印刷页又不印题号（只写「30 seconds to write your answers」，题号在学生练习页上）时，题号只能人工给出，**新出现这种练习要在里面加一行**。
  - `stem_checklist.py` —— 列出题面里被 OCR 弄坏的行（填空被吞、选项挤成一行、单词粘连），生成待人工核对的草稿，不写数据。
  - `verify_data.py` —— 数据体检：段首是否落在语音上、`beep` 是否在 `to` 之前且留白是静音、有没有词时间戳伸进留白、裁切框是否重叠或出页。`--compare` 会和 HEAD 里的版本对比。改完内容 JSON 跑一遍，问题数应为 0。
- `tools/prepare/fixes-draft/` 是**待人工核对的草稿**（如 `stems.md`），不进 `fixes/`，不会被自动应用，也不进 `public/content/`。确认后的文字要人工写进 `tools/prepare/fixes/<content-id>.txt` 再重新导入。

## 数据

- 线上内容：`public/content/<id>.json`（切点 + 原文 + 词级时间戳），`public/content/index.json` 是索引。
- 本机内容：IndexedDB `listening-local`（库 `contents` 存 JSON + `files` 存 Blob）。`src/lib/localStore.ts` 读写；路径直接沿用 JSON 里的 `audio/…`、`source/…`、`sheet/…`，读出内容时换成 `blob:` URL（同一批 URL 按路径缓存，重导入/删除要 revoke）。
- `loadIndex()` 把本机条目并进线上索引（同 id 覆盖），`loadContent()` 优先本机。所以本机导入不影响线上那 27 条，重新导入只改这台设备。
- 本机条目在 `Summary` 上带 `local` / `localNote`（待核对原因）/ `firstFrom`（第 1 题起点，界面可改）。
- 每道题可能有 `covers`：**这道题覆盖的印刷题号数组**（如 `[1, 2, 3]`）。只有成组题的练习才有——一次答题留白覆盖好几道印刷题（印刷页写「answer Questions 1 and 2」）时，讲评页据此显示「第 1–3 题 / 共 7 题」，否则屏幕上的题号和学案上的对不上；没有这个字段的练习照旧显示「第 N 题」。解析见 `tools/prepare/lib_covers.py`。
- 音频：`public/audio/<id>.mp3`，80 MB（64 kbps 单声道，`tools/prepare/shrink_audio.py` 转）；站点启动时按文件缓存到 IndexedDB。
- 原文/题目截图：`public/source/<id>.jpg`、`public/sheet/<id>.jpg`。
- 不切音频文件，只存秒数；改切点只改 JSON。

## 浏览器侧

- **`public/sw.js` 的 `DATA` 必须和 `src/lib/api.ts` 的 `CONTENT_CACHE` 同名同版本**（现在都是 `listening-data-v6`）。service worker 接管之前，页面读到的内容 JSON 由 `api.ts` 写进同一个桶；两边不一致，断网时就会读不到或读到旧的。
- **改过 `public/content/*.json` 之后要把这个版本号提一级**（`sw.js` 的 `DATA_VERSION` + `api.ts` 的 `CONTENT_CACHE` 一起改）。不提版本的话，断网的机器会继续用旧桶里的 JSON；`sw.js` 的 `activate` 会把旧桶删掉。
- 从线上页面（`*.github.io`）跨域探测 `127.0.0.1` 已经没有用了（素材导入不再连本机服务）；`tools/serve.py` 的 CORS 白名单还在，只是给老 `/api` 用的。
- 下载速度：GitHub Pages 在国内约 0.2–0.4 MB/s，所以音频压到 64 kbps 单声道（`tools/prepare/shrink_audio.py`，267 → 80 MB）；
  备课室预下载 3 条并发；`useNextItem` 在当前这条缓存好后预取「下一条」。改这几处时别退回串行。
- **浏览器导入的坑**（`src/lib/import/`）：
  - `ocr.ts` 用自托管的 tesseract 资源（`public/tesseract/`，worker + 4 个 core 变体 + `eng.traineddata`）。新版浏览器会先请求 `tesseract-core-relaxedsimd-lstm.wasm.js`，只放 simd 版本会 404，所以四个变体都要在；`npm run ocr:assets`（`tools/copy-tesseract.mjs`）从 `node_modules` 重新拷 worker 和 wasm，`eng.traineddata` 不在 npm 包里，要靠仓库里那份。
  - 文件选择走 `onChange` 时先把 `Array.from(files)` 抄出来再清 `input.value`，否则读到的 `FileList` 已经空了（用得到的现象就是「选了文件但框里没反应」）。
  - 分段标记的正则要把停顿长度限制成 `[6-9]|\d{2,}` 秒：原文里 5 秒的做菜步骤停顿也会匹配 `-second pause`，不限制就会多切。
  - 标记数 ≠ 音频答题留白数时**不硬切**：整页原文给每题，并在 `localNote` 里写「待核对」。
  - 第 1 题起点：按后面几题的「印刷词数 / 实际秒数」估语速再倒推，并往前留 6 秒以上余量（宁可多带前奏也不切正文）。
    本机记录里存了一份 240 段的响度轮廓，素材列表画成可点的波形，点哪就从哪开始；`firstFrom` 改了只动 JSON，不动音频。

## 界面风格

- 与用户另一个站点 `daka-statistics`（打卡成绩统计）同一套语言：**蓝 `#2563eb` 主色、浅灰底 `#f1f4f9`、白卡片 + 1px `#e5e9f0` 边框 + 极轻阴影**，状态色走绿/琥珀/红，圆角 9（小件）/14（卡片）。
- chrome 的做法照 daka：**顶部白底吸顶导航**（48px，品牌蓝字，链接 8px 圆角、选中是浅蓝底蓝字），页面标题 22–30px（以前 44px 的展示体量已经收掉了）。
- 分区标题（教材名、卡片标题）前面加 4px 蓝色小竖条，这是 daka 的签名，只用在**一级标题**上，不要层层都加。
- 字体改用系统栈（与 daka 一致）；课文正文将来若有文字版，只有 `.prose`（衬线、`--fs-lg`、`--lh-loose`）这一个入口——原文现在都是截图。
- 会滚的两页（素材库 / 素材导入）用 `html:has(.frame--page) { scrollbar-width: none }` 把滚动条藏掉：15px 的经典滚动条会把标题从 140 推到 133，六页就不再落在同一条竖线上（滚轮 / 触屏 / 键盘照常滚，只是没有滚动条指示）。
- 页面淡入只动 `opacity`，不要加 `translateY`：位移会在动画那一帧把页面撑高 6px，课堂页会闪一下滚动条。
- 全部集中在 `src/index.css` 顶部的 token 里，改配色只动 `:root` 和暗色媒体查询，不要在组件里写死颜色。

### 触屏与大屏

- 教室一体机是**触屏**，主要靠点：重要按钮必须一屏可见，不要指望快捷键。原则是**整页不滚**：`.review-wrap` 定高 `calc(100dvh - 48px)`，中间 `.panes` 自己分栏滚动，`.transport` 在它外面，永远贴在屏幕底部。
- 讲评页是**左右两栏**（`src/pages/Review.tsx` 的 `.panes`）：左「题目页（含答案）」、右「听力原文」，各占一半多一点，栏内滚动。收起一栏时它收成 118px 窄条（`.is-off`），另一栏接管全宽；≤1100px 宽改成上下两段。
- 矮窗口（高度 ≤720px）在 `src/index.css` 末尾有一组紧凑尺寸（题号键、播放键、页头），改播放条高度时两边一起看。
- **练习 / 答案 / 讲评** 三档开关渲染在 `App.tsx` 的顶栏里，三个页面位置固定；切换页面靠 `<main key={pageKey}>` 的 200ms 淡入（换题号不重挂，音频不会断）。
- 讲评页刻意**只留操作必需的东西**：题干卡（印在题目页上，重复）、缓存标签、下载提示卡、下一条入口、键盘提示都删过了。加回来之前先想清楚它是不是每节课都要点。
- 页面切换别改成整页跳转式动画，`prefers-reduced-motion` 下动画已经全局关掉了。
