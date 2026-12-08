# 听力助手 · 项目约定

课堂用的听力练习播放器 + 备课工具。读这份再动手。

## 部署

- 线上：https://renaissan3e.github.io/listening-assistant/ （GitHub Pages，仓库**公开**）
- 公开仓库才能用免费 Pages；也就是说**教材音频对外可下载**，这是用户知情的取舍。
- **分支先行**：assistant 的任何改动（代码、内容 JSON、文档）都先提交到分支并 push 分支，**由用户确认后才合并进 `main`**。不要直接提交或推送 `main`。
- **`main` = 立刻上线生产**（合并进 `main` 就触发 Actions 构建，约 2 分钟，公开仓库 Actions 免费）。所以分支上也要**攒批**：本地改完、`npm run build` 通过、用本地 `serve.py` 点过一遍，再提给用户确认。
- 回滚：Revert 那一次提交再 push，或重跑旧的 Actions 运行。
- 例外：备课室「发布」按钮是内容更新，由用户主动点（它自己 commit + push `main`，等于用户当场确认）。

## 网络

- `github.com:443` 直连会被 reset，git 必须走系统代理：`git config --global http.proxy http://127.0.0.1:7897`。
- 大包（>200 MB）一次推会被断，音频按教材分批提交。

## 本地服务

- `python tools/serve.py` → `http://127.0.0.1:8780`：既是播放站，也提供 `/api`（导入、校对、发布）。
- 桌面快捷方式「听力助手备课」= `pythonw tools/serve.py --no-build --open`。
- 线上「素材导入」页的启动按钮走 `la-prep://`，安装器：`python tools/install_launcher.py`（写入 HKCU，无需管理员）。

## 内容制作

- 一条练习 = 一个 mp3 + 一张原文截图；`tools/prepare/batch.py` 批量导入（`--dry` 只检查分段）。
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

- 内容：`public/content/<id>.json`（切点 + 原文 + 词级时间戳），`public/content/index.json` 是索引。
- 每道题可能有 `covers`：**这道题覆盖的印刷题号数组**（如 `[1, 2, 3]`）。只有成组题的练习才有——一次答题留白覆盖好几道印刷题（印刷页写「answer Questions 1 and 2」）时，讲评页据此显示「第 1–3 题 / 共 7 题」，否则屏幕上的题号和学案上的对不上；没有这个字段的练习照旧显示「第 N 题」。解析见 `tools/prepare/lib_covers.py`。
- 音频：`public/audio/<id>.mp3`，267 MB；站点启动时按文件缓存到 IndexedDB。
- 原文/题目截图：`public/source/<id>.jpg`。
- 不切音频文件，只存秒数；改切点只改 JSON。

## 浏览器侧

- **`public/sw.js` 的 `DATA` 必须和 `src/lib/api.ts` 的 `CONTENT_CACHE` 同名同版本**（现在都是 `listening-data-v6`）。service worker 接管之前，页面读到的内容 JSON 由 `api.ts` 写进同一个桶；两边不一致，断网时就会读不到或读到旧的。
- **改过 `public/content/*.json` 之后要把这个版本号提一级**（`sw.js` 的 `DATA_VERSION` + `api.ts` 的 `CONTENT_CACHE` 一起改）。不提版本的话，断网的机器会继续用旧桶里的 JSON；`sw.js` 的 `activate` 会把旧桶删掉。
- 从线上页面（`*.github.io`）跨域探测 `127.0.0.1` 受 Chrome「本地网络访问」策略影响，可能要用户允许一次；`素材导入` 页提供了「已经启动了，进入导入」兜底链接。`tools/serve.py` 的 CORS 白名单放行 `*.github.io` 与本机 8780。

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
