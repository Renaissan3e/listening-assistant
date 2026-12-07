# 听力讲评 · 项目约定

课堂用的听力练习播放器 + 备课工具。读这份再动手。

## 部署

- 线上：https://listening-assistant.netlify.app（Netlify 从**私有**仓库构建）
- **`git push origin main` = 立刻上线生产**。所以**攒批推送**：本地改完、`npm run build` 通过、用本地 `serve.py` 点过一遍，等一批改动齐了再推，不要改一处推一次。
- 回滚：Netlify → Deploys → 选旧版本 → **Publish deploy**。
- 例外：备课室「发布」按钮是内容更新，由用户主动点。

## 网络

- `github.com:443` 直连会被 reset，git 必须走系统代理：`git config --global http.proxy http://127.0.0.1:7897`。
- 大包（>200 MB）一次推会被断，音频按教材分批提交。

## 本地服务

- `python tools/serve.py` → `http://127.0.0.1:8780`：既是播放站，也提供 `/api`（导入、校对、发布）。
- 桌面快捷方式「听力讲评备课」= `pythonw tools/serve.py --no-build --open`。
- 线上「素材导入」页的启动按钮走 `la-prep://`，安装器：`python tools/install_launcher.py`（写入 HKCU，无需管理员）。

## 内容制作

- 一条练习 = 一个 mp3 + 一张原文截图；`tools/prepare/batch.py` 批量导入（`--dry` 只检查分段）。
- **切段锚点是原文里印刷的 `(beep) (8-second pause)`**，和音频里的停顿一一对应。不要按 "Question N" 解析——题库里有播报+编号题、访谈、剧本三种格式，锚点法是唯一通用的。
- OCR 用 RapidOCR，整页切两块重叠识别再合并（整页偶尔漏行）。OCR 缓存键必须带目录：LEW/LEAP 有同名章节页（`5B-CH3-skills time.jpg`）。
- 校对稿 `tools/prepare/fixes/<content-id>.txt` 存在时优先于 OCR，格式见 `fixes.py`。

## 数据

- 内容：`public/content/<id>.json`（切点 + 原文 + 词级时间戳），`public/content/index.json` 是索引。
- 音频：`public/audio/<id>.mp3`，267 MB；站点启动时按文件缓存到 IndexedDB。
- 原文/题目截图：`public/source/<id>.jpg`。
- 不切音频文件，只存秒数；改切点只改 JSON。

## 浏览器侧

- 从 Netlify 页面跨域探测 `127.0.0.1` 受 Chrome「本地网络访问」策略影响，可能要用户允许一次；`素材导入` 页提供了「已经启动了，进入导入」兜底链接。
- Netlify 免费函数请求体上限 ~6 MB，音频（10 MB）不能走函数；免费构建额度 300 分钟/月。
