# 听力助手 · 整站 UI 返工规格书

> 给实现者。标准是「照着改就行」：每个数值都是 px/rem/token 名/完整选择器，不写「适当增大」。
> 范围：`src/index.css`、`src/App.tsx`、`src/pages/*.tsx`、`src/components/*.tsx`、`src/main.tsx`、`src/lib/{useContent,nextItem}.ts`。
> 不在范围：内容 JSON、音频、截图、Python 工具链、logo、字体系统、依赖。
> 依据的审计结论在每节用 `index.css:行号` 标出；行号对应 `main` 分支 `2a2e965` 的 `src/index.css`（1772 行）。

## 0. 红线（先读，后面所有决定都服从它）

1. **教室一体机是触屏，1920×1080，2–3 米外要能读。** 任何「靠 hover 才出现的信息」都等于不存在（`index.css:517–519` 的 `.card-add .tip`）。
2. **课堂三页（练习 / 答案 / 讲评）整页不滚。** 只有讲评页现在遵守（`index.css:730`）；练习、答案两页要补齐。
3. **讲评页只留操作必需的东西。** 加回任何元素必须写理由（见 §3.6.7）。
4. **所有可点的东西命中区 ≥ 44px。** 现在有 6 处不达标（§1.6）。
5. **页面标题永远在同一条竖线上。** 三种栏宽并存导致换页标题横跳约 314px（`index.css:176 / 252 / 260`）。
6. **配色只动 `:root` 与暗色媒体查询**（AGENTS.md），本规格不引入新颜色，只新增字号/间距/命中区 token。
7. **不加依赖、不换字体、不做花哨动效**；`prefers-reduced-motion` 下动画必须全关（`index.css:131–139` 已有，保持）。

---

## 1. 设计系统

### 1.1 字号阶梯（6 级，取代现在散落的 15 个字号 + 5 处 clamp）

根字号保持浏览器默认 16px（不改 `html{font-size}`）。理由：一体机分辨率固定，viewport 流体字号会让 1100px 断点上的题号键溢出；真正需要 3 米可读的是原文截图和题号键，前者是图片（由已有的 1×/1.5×/2× 缩放控制），后者用 28px 单独放大。

`body` 从 `font-size:15px` 提到 `var(--fs-md)`（16px）。理由：15px 在 2 米外已经吃力，而全站 15px 以上的字号只有 4 个，说明大部分文字都在「刚好能读」的边缘。

| token | rem | px | 用途 | 行高 |
|---|---|---|---|---|
| `--fs-xs` | 0.75rem | 12px | 眉标（教材·单元）、单位名、时间码、pill、表格小注 | `--lh-snug` 1.4 |
| `--fs-sm` | 0.875rem | 14px | 次要说明、卡片 meta、顶栏导航、`.hint` | `--lh-body` 1.6 |
| `--fs-md` | 1rem | 16px | 正文、按钮、输入、题干选项 | `--lh-body` 1.6 |
| `--fs-lg` | 1.125rem | 18px | 卡片标题（练习卡、备课室行）、pane 标题、播放键文字 | `--lh-snug` 1.4 |
| `--fs-xl` | 1.375rem | 22px | 页面标题 h1 | `--lh-tight` 1.25 |
| `--fs-2xl` | 1.75rem | 28px | **题号键上的数字**（讲评、练习共用） | `--lh-tight` 1.25 |

行高 token：`--lh-tight: 1.25`、`--lh-snug: 1.4`、`--lh-body: 1.6`、`--lh-loose: 1.9`（只给衬线原文）。

**低于 12px 的字号全部废除**（现在有 10.5 / 11 / 11.5 / 12.5 四档）。**所有 `clamp()` 字号删除**，改成固定 token——课堂屏只有 1920 和 1440 两档常见宽度，clamp 在这两档之间产生的差异（18↔22、16↔20）没有任何收益，只会让不同机器上同一页看起来不一样。

现有字号 → token 映射（实现时逐条替换）：

| 现有（值 / 选择器） | 换成 |
|---|---|
| `10.5px` `.line .who`（781–800，已死） | 删除 |
| `11px` `.aside-label`（897）、`.now-who`（1538，已死） | `--fs-xs` / 删除 |
| `11.5px` `.kicker`（313）、`.card-add .tip`（509）、`.check-item .muted`（1293）、`.q-kicker`（1442，已死） | `--fs-xs` |
| `12px` `.tick-label`（1080）、`.now-tag`（1527，已死）、`.field label`（1191） | `--fs-xs` |
| `12.5px` `.unit-title`（390）、`.card-meta`（443）、`.pill`（630）、`.q-opt-label`（1476） | `--fs-xs`（`--fs-sm` 用于 `.card-meta`：它是要读的元信息，不是标签） |
| `13px` `.seg-btn`（217）、`.hint`（704）、`.btn.small`（587）、`.order`（1119）、`.mode-btn`（1622） | `--fs-sm` |
| `13.5px` `.desc`（435，已死）、`.practice-card h3`?（421 是 16）、`.check-item`（1277）、`.editor`（1319） | `--fs-sm`（`.editor` 保留 14px 等宽） |
| `14px` `.page-head p`（278）、`.notice`（333）、`.btn`（534 是 14.5）、`.tab`（1154）、`.pane-title`（1686）、`.pane-toggle`（1709） | `--fs-sm` |
| `14.5px` `.btn`（534） | `--fs-md` |
| `15px` `body`（102）、`.sub`（303）、`.q-options li`（1470） | `--fs-md` |
| `16px` `.practice-card h3`（421）、`.today-title`（1130）、`.wake-card b`（1339） | `--fs-lg` |
| `17px` `.book-title`（370） | `--fs-lg` |
| `18px` `.line`（784，已死）、`.btn.icon`（576） | 删除 / `--fs-lg` |
| `19px` `.qbtn`（917） | `--fs-2xl` |
| `20–24px` `.title.small`（296）、`22–26px` `.page-head h1`（269）、`24–30px` `.title`（290） | `--fs-xl`（22px，三个类合并成一个 h1 样式） |
| `clamp(18px,1.45vw,23px)` `.q-stem`（1451）、`clamp(16px,1.25vw,20px)` `.line.question`（809）、`clamp(19px,1.5vw,28px)` `.now-text`（1554） | 见 §5 死 CSS |

### 1.2 间距阶梯（4px 基数，9 档）

```
--sp-1: 4px   --sp-2: 8px   --sp-3: 12px  --sp-4: 16px  --sp-5: 20px
--sp-6: 24px  --sp-8: 32px  --sp-10: 40px --sp-14: 56px
```

替换规则（现有值 → token）：`2px → --sp-1`（`.seg` gap、`.zoom-ctl` gap）、`3px → --sp-1`、`5px → --sp-1`（`.practice-card` gap）、`6px → --sp-2`（按钮 gap、`.pc-row` margin-top 7 → `--sp-2`）、`7px → --sp-2`、`8px → --sp-2`、`10px → --sp-3`、`11px → --sp-3`、`12px → --sp-3`、`13px → --sp-3`、`14px → --sp-4`、`16px → --sp-4`、`18px → --sp-5`、`20px → --sp-5`、`22px → --sp-6`、`24px → --sp-6`、`28px → --sp-8`、`30px → --sp-8`、`34px → --sp-10`（`.book` margin-top）、`40px → --sp-10`、`56px → --sp-14`。
唯一例外：`.qgrid` / `.qstrip__row` 的 gap 用 `--sp-2`（8px），`.panes` 的 gap 用 `--sp-3`（12px）——这两个是「键之间」和「栏之间」的语义，不与文字间距混用。

### 1.3 圆角（4 值，取代 6/7/8/9/14/999 混用）

| token | 值 | 用途 |
|---|---|---|
| `--radius-xs` | 6px | 进度条内条、截图（`.shot` / `.sheet-img`）、代码、`.progress .tick` |
| `--radius-sm` | 9px | 按钮、输入、题号键、pill、tab、`.check-item`、`.log` |
| `--radius` | 14px | 卡片、pane、actionbar、notice |
| `--radius-full` | 999px | 进度条、`.knob`、`.play-big`、`.order`、`.card-add`（若保留圆形） |

现有 `7px`（`.pill` 627、`.card-add .tip` 506、`.pane-toggle` 1706、`.tick` 1069）→ `--radius-sm`；`8px`（`.seg-btn` 214、`.mode-btn` 1619、`.card-actions .btn` 467、`.shot` 1566、`.sheet-img` 1604、`.word` 817、`.line.active` 852）→ `--radius-sm`（截图类 → `--radius-xs`）；`6px`（`:focus-visible` 128、`.log` 1243 已是 9）→ `--radius-xs`；`999px`（`.progress` 1039、`.fill` 1046、`.knob` 1057、`.tab` 1151、`.zoom-ctl` 1494）→ `--radius-full`（`.tab` 改用 `--radius-sm`，理由：tab 现在和按钮是同一类东西，形状不该不同）。
**删除 `--radius-lg`（index.css:34）**——全站无引用。

### 1.4 阴影 / 边框 / 状态色（沿用，不新增）

- 阴影：`--shadow-sm`（卡片）、`--shadow-md`（actionbar、hover 卡片）、`--shadow-lg`（只给 `main.tsx` 的全局 toast，**保留**，它有引用）。
- 边框：卡片/面板 `1px solid var(--line)`；可点控件 `1px solid var(--line-strong)`；hover 边框 `var(--fg)`（按钮）或 `var(--primary)`（题号键、tab）。不新增边框色。
- 状态色：`--ok / --ok-soft`、`--bad / --bad-soft`、`--warn / --warn-soft`、`--primary / --primary-soft`。`.notice.wait` 用 primary-soft，`.notice.warn` 用 warn-soft，`.notice.error` 用 bad-soft。**不加 `--info`**：等待态已经由 primary-soft 承担。

### 1.5 暗色

三页课堂页（练习/答案/讲评）统一在 `App.tsx` 的 `.app` 上挂 `force-light`（`route.name` 是三者之一时），删掉各页自己写的 `force-light`（Practice.tsx:85/92/116、Review.tsx:257/264/312、Answers.tsx 缺）。理由：答案页现在漏挂（Answers.tsx:27），系统暗色下会在两页浅色之间突然变黑；集中到一处就不会再漏。素材库 / 备课室 / 素材导入保留系统主题（那是老师自己的笔记本）。

### 1.6 触屏命中区（`--hit: 44px`）

| 现状 | 值 | 处理 |
|---|---|---|
| `.seg-btn`（211） | 32px | 视觉高度保留 32px，加 `position:relative` + `::after{content:"";position:absolute;inset:-6px -2px}` 把命中区撑到 44px。理由：顶栏 48px 是 daka 的签名，不能为了命中区把导航撑胖。 |
| `.mode-btn`（1616） | 36px | 同上，`::after{inset:-4px -2px}` → 44px。 |
| `.card-add`（474） | 26px | **删除这个圆形按钮**，改成卡片页脚里带文字的 44px 按钮（§3.1）。 |
| `.card-actions .btn`（464） | 32px | `min-height: var(--hit)`。 |
| `.pane-toggle`（1704） | ≈29px | `min-height: var(--hit); min-width: 64px; padding: 0 var(--sp-3)`。 |
| `.btn.small`（585） | 34px | 删除 `.btn.small`（唯一使用者是 `.next-item`，它搬进 actionbar 用默认 52px 高度）。 |
| `.btn`（528） | 42px | `min-height: var(--hit)`。 |
| `.tab`（1148） | 38px | `height: var(--hit)`。 |
| `.check-item`（1267） | ≈38px | `min-height: var(--hit); padding: var(--sp-2) var(--sp-3)`。 |
| `.qbtn`（911） | 56px | 保留 56×56（讲评/练习共用，见 §1.7 改名）。 |
| `.card-add .tip`（501） | hover 才出 | 删除（红线 1）。 |
| `title=` 属性当唯一解释（Practice.tsx:140/178/192、Review.tsx:479） | 触屏不可见 | 禁用态必须在界面上有文字说明（§3.4.5、§3.6.6）。 |
| `.btn.icon`（573） | 42×42 | `width/height: var(--hit)`。 |

### 1.7 token 增删一览

新增（写进 `:root`，7–49 行那段）：
`--fs-xs --fs-sm --fs-md --fs-lg --fs-xl --fs-2xl`、`--lh-tight --lh-snug --lh-body --lh-loose`、`--sp-1 … --sp-14`（9 个）、`--radius-xs --radius-full`、`--hit`、`--frame-max --frame-pad --topbar-h --col-form --col-list`。
删除：`--radius-lg`。
保留不动：全部颜色、阴影、`--ease --dur`、三个字体栈（`--font-serif` 暂时无使用者，见 §5.3）。
暗色媒体查询（54–84）只同步删除 `--shadow-lg` 以外的无用项——即只删 `--radius-lg` 的暗色对应行（无）。

---

## 2. 统一页框

### 2.1 病根

五套外壳：`.wrap`（1180，padding `22px 20px 56px`）、`.wrap.wide`（1840）、`.practice-wrap`（无规则，只作 hook）、`.review-wrap`（`calc(100dvh - 48px)`，padding `14px 20px 12px`，`overflow:hidden`）、`.prep`（760）。后果：1920 下左边距 140 / 390 / 76px 三种；底部留白 56 vs 12；是否滚动每页不同。

### 2.2 三条规则

**规则 1 — 外框只有一个尺寸，和顶栏对齐。**
```css
.frame {
  width: 100%;
  max-width: var(--frame-max);   /* 1680px，与 .topbar-inner 的 max-width 同值 */
  margin: 0 auto;
  padding-inline: var(--frame-pad); /* 20px；≤640 → 14px */
}
```
`--frame-max: 1680px` 复用 `.topbar-inner`（index.css:176）现值。理由：顶栏的品牌名是全站最左的固定元素，页面标题必须和它对齐；把 `.wrap` 改成 1680 之后，1920 屏上标题左边距 = 品牌左边距 = 140px，换页不再横跳。

**规则 2 — 内容默认左对齐到外框，不居中。** 需要限宽的块用列上限 token 并保持左对齐：
`--col-list: 1180px`（备课室行、说明块）、`--col-form: 760px`（导入表单）。
理由：居中会让「标题在 140px、内容在 370px」，又造出一条新的错位线。

**规则 3 — 滚动只有两种，由 frame 变体决定。**
```css
.frame--page {            /* 素材库 / 备课室 / 素材导入：整页滚 */
  padding-block: var(--sp-6) var(--sp-14);
}
.frame--app {             /* 练习 / 答案 / 讲评：整页不滚 */
  height: calc(100dvh - var(--topbar-h));   /* --topbar-h: 48px */
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
  padding-block: var(--sp-4) var(--sp-3);
  overflow: hidden;
}
main { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
```
理由：`main` 现在是 block，`.frame--app` 的定高要靠它不额外撑高；`main` 变 flex 列之后 `.frame--app` 正好填满 100dvh−48px，`.app{min-height:100dvh}` 不会产生滚动条。

**顶栏的 1px 边框要算进 48px。** 现在 `.topbar` 是 `border-bottom:1px` + `.topbar-inner{height:48px}`（index.css:166–183），实际占 49px，而 `.review-wrap` 正好是 `calc(100dvh - 48px)`，于是讲评页永远多出 1px 滚动条。改成 `.topbar{height:var(--topbar-h); display:flex; align-items:stretch}` + `.topbar-inner{height:100%}`（`box-sizing:border-box` 下 48px 含边框）。

### 2.3 每页用哪种

| 页面 | frame | 外框 | 内容列 | 整页滚动 | 底部留白 |
|---|---|---|---|---|---|
| 素材库 | `--page` | 1680 | 满外框（卡片网格） | 是 | `--sp-14` 56px |
| 备课室 | `--page` | 1680 | `--col-list` 1180 | 是 | `--sp-14` 56px |
| 素材导入 | `--page` | 1680 | 左 `--col-form` 760 + 右说明列 | 是 | `--sp-14` 56px |
| 练习 | `--app` | 1680 | 满外框，两栏（播放器 / 题号键） | **否** | `--sp-3` 12px |
| 答案 | `--app` | 1680 | 满外框（单个 pane） | **否** | `--sp-3` 12px |
| 讲评 | `--app` | 1680 | 满外框（`.panes` 两栏） | **否** | `--sp-3` 12px |

### 2.4 页面骨架（三个共用类）

```css
.frame__head {                 /* 标题区：kicker + h1 (+ 右侧动作) */
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-5);
  min-height: 64px;           /* app 页固定 64px，pane 高度因此稳定 */
}
.frame--page > .frame__head { align-items: flex-end; margin-bottom: var(--sp-5); min-height: 0; }
.frame__body { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: var(--sp-4); }
.frame--app > .frame__body { justify-content: center; }   /* 练习页内容少：垂直居中，别把空白全堆在下面 */
.actionbar { … }              /* 见 §3.6.4，练习/答案/讲评共用 */
```
`.frame__head` 的 h1 统一：`font-size: var(--fs-xl); font-weight:700; line-height: var(--lh-tight); margin:0`。**`.title` / `.title.small` / `.page-head h1` 三个类合并成这一个 h1 规则**（现在三个类三种字号，`:269 / :290 / :296`）。
`.kicker` 保留类名（5 个文件在用），改成 `--fs-xs` / 700 / `letter-spacing:.12em` / `text-transform:uppercase` / `var(--muted)`，行高 1.4。

### 2.5 顶栏

```css
.topbar-inner { max-width: var(--frame-max); height: var(--topbar-h); padding-inline: var(--frame-pad); gap: var(--sp-3); }
.brand { font-size: var(--fs-sm); font-weight: 700; }      /* 14px，daka 的品牌蓝字 */
.seg-btn { height: 32px; padding: 0 var(--sp-3); font-size: var(--fs-sm); border-radius: var(--radius-sm); position: relative; }
.seg-btn::after { content: ""; position: absolute; inset: -6px -2px; }   /* 44px 命中区 */
.mode-btn { height: 36px; padding: 0 var(--sp-4); font-size: var(--fs-sm); border-radius: var(--radius-sm); position: relative; }
.mode-btn::after { content: ""; position: absolute; inset: -4px -2px; }
```
新增：**「备课室」导航项在清单非空时带数量**——`备课室` 后面跟一个 `--fs-xs` 的计数徽标（`App.tsx` 里 `today.ids.length`，`.seg-btn .count`：`min-width:18px; height:18px; padding:0 5px; border-radius:var(--radius-full); background:var(--primary); color:var(--on-primary); font-size:var(--fs-xs); font-variant-numeric:tabular-nums`）。理由：课堂节奏里「今天排了几条」是每次都要确认的数，现在只有点进备课室才看得到。
**删除** `@media (max-width:640px)` 里的 `.topbar{width:calc(100% - 16px)}`（index.css:1363–1365）——它让吸顶栏在窄屏上不是满宽，右边露一条底色。窄屏顶栏改成：`.topbar-inner{overflow-x:auto; scrollbar-width:none}`，导航项不换行、可横向滑。

### 2.6 全局 toast（main.tsx）

现在用内联 style 固定在 `top:78px; left:50%`，会盖住讲评页的题号键。改成类 `.toast`（写在 index.css）：
```css
.toast { position: fixed; top: calc(var(--topbar-h) + var(--sp-2)); right: var(--frame-pad); z-index: 60;
  display: flex; align-items: center; gap: var(--sp-4); width: max-content; max-width: min(520px, calc(100vw - 32px));
  padding: var(--sp-4) var(--sp-5); box-shadow: var(--shadow-lg); }
```
理由：右上角是全站唯一长期空着的区域（标题在左、题号键居中），不会盖住任何操作。

---

## 3. 六页逐页重排

### 3.1 素材库（`src/pages/Library.tsx`）

**box tree**
```
.frame.frame--page
├─ .frame__head
│  ├─ div (h1「素材库」+ p 副标题「按教材和章节分层…共 27 条。」)
│  └─ .head-actions  →  [去备课室 · 3 条]（today 非空时才有，ghost，44px）
├─ (error) .card.notice.error + [重新读取] 按钮
├─ (loading) .skeleton-grid（6 个 .skeleton-card）
├─ (items.length === 0) .empty  →  「素材库里还没有练习」+ [去素材导入]（primary）
└─ section.book × N
   ├─ h2.book-title（18px + 4px 蓝竖条）
   └─ div.unit × M
      ├─ .unit-title（12px 大写 muted）
      └─ .grid-cards → article.card.practice-card × K
         ├─ h3（18px，单行省略）
         ├─ .card-meta（14px：「8 题 · 9:04」）
         └─ .pc-row
            ├─ button.btn.ghost.btn--add   「＋ 加入备课室」/「✓ 已在备课室」(disabled)
            ├─ button.btn.primary          「播放」
            └─ button.btn                  「讲评」
```

**关键尺寸**
- `.grid-cards { grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: var(--sp-3); }` → 1920（外框内容宽 1640）下 5 列，1440 下 4 列，1100 下 3 列，≤640 下 1 列。理由：300px 是「三个 44px 按钮能排在一行」的最小卡宽（`加入备课室`≈116 + `播放`≈52 + `讲评`≈52 + 2×8 gap = 236 ≤ 300−2×14 padding = 272）。
- `.practice-card { padding: var(--sp-4); gap: var(--sp-1); }`；`h3 { font-size: var(--fs-lg); padding-right: 0 }`（原来的 `padding-right:30px` 是给右上角圆形 ＋ 让位的，＋ 搬走后删掉）。
- `.pc-row { margin-top: var(--sp-3); gap: var(--sp-2); }`，`.card-actions` 与 `.pc-row` 合并成一个 flex 行（现在 `.pc-row` 和 `.card-actions` 两层嵌套做同一件事）。
- **删除 `.card-add`（index.css:470–519）与 `.card-add .tip`**：hover 提示在触屏上等于没有。改成 `.btn--add`：`min-height:var(--hit); padding:0 var(--sp-3); font-size:var(--fs-sm)`，图标 `Icon name="plus"|"check" size={16}`，文字常驻。已加入时 `disabled` + 「已在备课室」+ `--ok` 色文字。
- 卡片 hover 的 `transform: translateY(-1px)` 保留（触屏无 hover，不影响）。

**空态 / 加载 / 错误**
- 加载：`.skeleton-grid`（同 `.grid-cards` 列宽）+ `.skeleton-card{height:132px; border-radius:var(--radius)}`，用 `linear-gradient`  shimmer？**不做动画**：只用静态 `background: var(--surface-2)`。理由：`prefers-reduced-motion` 下动画全关，骨架屏的闪烁本来就会被关掉，不如直接静态。
- 错误：`.card.notice.error` + `[重新读取]`（`App.tsx` 的 `loadIndex()` 暴露一个 `reload`）。理由：教室网络不稳，刷新整页比让学生等老师找刷新键快。
- 空态：`.empty`（`.card` + `padding: var(--sp-10) var(--sp-6)`，居中，标题 18px + 说明 14px + primary 按钮）。现在 `items === []` 时页面只有一个标题（Library.tsx:38–40 只处理 error / null）。

### 3.2 备课室（`src/pages/Today.tsx`）

**box tree**
```
.frame.frame--page
├─ .frame__head
│  ├─ div (h1「备课室」+ p「共 3 条 · 合计 27 分 12 秒 · 已缓存 2/3」)
│  └─ .head-actions → [开始上课 · Practice 1](primary) [预下载全部音频] [清空](ghost, 两步确认)
├─ (download) .card.notice  （进度 / 失败清单 / 完成）
├─ (empty) .empty → 「今天还没有排练习」+ [去素材库](primary)
└─ .today-list (max-width: var(--col-list))
   └─ .card.today-row × N
      ├─ .order（36px 圆点，序号）
      ├─ .today-main（kicker + .today-title 18px + .card-meta 14px + 缓存 pill）
      └─ .row-actions → [↑][↓](44 icon ghost) [练习](primary) [讲评] [移出](ghost, 两步确认)
```

**关键决定**
- **「开始上课」从页面底部搬到页头**（Today.tsx:245–249 的 `.btn.wide` 删除）。理由：它每节课都要点一次，不能放在需要滚动才能到的地方；页头右侧是全站一致的「主动作」位置（素材库的「去备课室」也在那）。
- **页头副标题给总时长**：`共 N 条 · 合计 mm 分 ss 秒 · 已缓存 x/y`。理由：审计指出全站没有总时长；老师排课要的是「这一节够不够」。**不加起止时钟时间**——应用不知道几点上课，凭空加一个输入框只会多一个要维护的字段；总时长已经回答了「够不够」的问题。
- **删除需要二次确认**：`.row-actions` 的 `×`（Today.tsx:237）改成文字按钮「移出」，点一次变成「确认移出」（`--bad` 色），4 秒后自动退回，或点旁边出现的「取消」。理由：触屏上误触率远高于鼠标，而「移出」不可撤销；`confirm()` 弹窗在一体机上会被系统对话框抢焦点，不用它。`清空` 同样两步（文案「清空」→「确认清空全部」）。
- `.today-actions`（index.css:1134）现在同时是页头和行内的类 → 拆成 `.head-actions`（页头，`flex:none; gap:var(--sp-2)`）和 `.row-actions`（行内，`margin-left:auto; gap:var(--sp-2)`）。
- `.today-row { padding: var(--sp-4) var(--sp-5); gap: var(--sp-4); }`，`.order{ width:36px; height:36px; font-size:var(--fs-sm) }`。
- 「用 ↑ ↓ 调顺序」这句提示删除（触屏没有键盘，提示无效）；按钮自带 `aria-label`。

### 3.3 素材导入（`src/pages/Prep.tsx`）

**box tree**
```
.frame.frame--page
├─ .frame__head（h1「素材导入」+ p「识别原文、按停顿拆段、生成播放数据。」）
├─ (available === null) .skeleton-form（3 个 .skeleton 块，高度固定）
├─ (available === false) .card.wake-card  （不变，按钮 44px）
└─ (available === true)
   ├─ .seg-tabs → [导入][校对][发布]（44px 高，.seg-btn 变体）
   ├─ tab=import  .prep-grid
   │  ├─ .prep-form（--col-form 760）
   │  │  ├─ .field × 2（dropzone 60px → 64px）
   │  │  ├─ .prep-row（教材 / 单元 / 标题）
   │  │  ├─ (error) .card.notice.error
   │  │  ├─ .prep-actions → [开始导入](primary) + .hint
   │  │  └─ .log
   │  └─ aside.card.prep-guide（说明列）
   │     ├─ h2「导入流程」（18px + 蓝竖条）
   │     ├─ ol 4 步：① 选 mp3 ② 选原文截图 ③ 核对教材 / 单元 / 标题 ④ 开始导入（3–5 分钟）
   │     ├─ .pill.ok「本机服务已连接 · 8780」
   │     └─ p 提示：音频与截图都只在本机处理
   ├─ tab=check   .prep-check（不变，尺寸见下）
   └─ tab=publish .card.publish
      ├─ h2「发布到线上」（18px + 蓝竖条）
      ├─ p 范围说明（必须写清，见下）
      ├─ ul 待发布清单（来自 /api/prep/state 里未发布的条目）
      └─ .prep-actions → [发布](primary，两步确认) + .hint
```

**关键决定**
- **`available === null` 必须渲染骨架屏，不能渲染表单**（Prep.tsx:287/330 现在只判 `=== false`）。理由：每次进页面先闪完整表单再换成唤醒卡，一体机上就是一次明显的「跳」。
- **760px 表单不再独占 1180 容器**：≥1100 用 `.prep-grid{ display:grid; grid-template-columns: minmax(0, var(--col-form)) minmax(0, 1fr); gap: var(--sp-6); align-items:start }`，右边放流程说明卡。理由：1920 上右半边空着，而第一次用的人正好需要知道「要选两个文件、然后等 3–5 分钟」。≤1100 单列。
- **发布必须写清范围 + 两步确认**。范围文案（原文照抄）：
  > 发布会把上面列出的 N 条新素材（音频 mp3、内容 JSON、原文截图）提交到仓库的 `main` 分支，GitHub Actions 约 2 分钟构建后线上生效。线上站点是公开的，教材音频可以被任何人下载。
  按钮：点一次变「确认发布 N 条到线上」，4 秒后退回。理由：这是全站唯一一个直接 push `main` 的动作，而 AGENTS.md 明确说 `main` = 立刻上线；范围不写清就等于让老师盲签。
- `.tab`（1151–1163）并入 `.seg-btn` 体系：`.seg-tabs{display:inline-flex; gap:2px; padding:3px; border-radius:var(--radius-sm); background:var(--surface-2)}`，按钮 `height:var(--hit)`。理由：`.tab` 和 `.seg-btn` 是同一个东西的两种样子（圆角 999 vs 8、38px vs 32px）。
- `.dropzone{ height: 64px }`，`.field input{ height: var(--hit) }`，`.check-item{ min-height: var(--hit) }`，`.editor{ min-height: 420px; font-size: var(--fs-sm) }`，`.log{ font-size: var(--fs-xs) }`。

### 3.4 练习（`src/pages/Practice.tsx`）

**box tree**
```
.frame.frame--app
├─ .frame__head
│  ├─ div（.kicker「LEAP 5B · CH1」+ h1「Practice 1」）
│  └─ .head-pills → .pill「8 题」.pill「9:04」.pill.ok「已缓存 · 断网可用」
├─ (notice) .card.notice.wait|warn|error   ← 音频状态，只在有问题时出现
├─ .frame__body
│  └─ .practice-grid
│     ├─ section.card.player-card
│     │  ├─ button.play-big（96px 圆，播放/暂停）
│     │  └─ .player-body
│     │     ├─ Progress（带题号 tick）
│     │     ├─ .time-row（0:00 / 9:04）
│     │     └─ p.hint（一句，见下）
│     └─ section.card.qstrip
│        ├─ .label「从第几题开始」
│        └─ .qstrip__row → button.qkey × 8（56×56，28px 数字）
└─ .actionbar
   ├─ .actionbar__actions → [从头播放] [核对答案](primary)
   └─ .actionbar__next → [下一条 ›]（有下一条时才有）
```

**关键决定**
- **整页不滚**（`.frame--app`）。现在练习页正文会滚（`.wrap.wide` 无高度约束），违反红线 2。内容在 1080 高下只占约 400px，`.frame__body{justify-content:center}` 把空白上下均分。
- **题号键从裸条改成卡片**（`.qstrip` 加 `.card` + `padding: var(--sp-4)`），和播放器并排成两栏：`.practice-grid{ display:grid; grid-template-columns: minmax(0,1fr) auto; gap: var(--sp-5); align-items:start }`。理由：1920 上题号键条孤零零挂在播放器下面，右边 1100px 全空；并排后「播」和「跳题」在同一视线高度。
- **`.stats` 行并入页头**（Practice.tsx:127–131 的独立 `.stats` 删除，pill 放 `.frame__head` 右侧）。理由：省 40px 高度，且 pill 和标题同行更像「这条练习的名片」。
- **删掉空的 `.sub`**（Practice.tsx:123）：27 条练习的 `subtitle` 全是空字符串，页面留着一个空段落。改成 `{content.subtitle && <p className="sub">…</p>}`。
- **两段 hint 合并成一句**（Practice.tsx:162–165 与 196）。保留在播放器卡里的一句：
  > 整段播放，含题干和 8 秒答题留白。竖线是每道题的起点，线上数字是题号。
  「现在在第 N 题」改成 `.head-pills` 里的一个 `.pill`「正在第 3 题」（`.pill.on`：`background:var(--primary-soft); color:var(--primary); border-color:transparent`），只有 `current > 0` 时出现。理由：它是要一眼看到的状态，不是说明文字；放在 hint 里会被忽略。
  「点大圆键开始 / 暂停。讲评模式播到提示音就停」这段删掉——第一句是废话（大圆键自己会说话），第二句属于讲评页。
- **三种起播入口收敛成两种**：大圆键（播放/暂停，位置 0）与题号键（从第 N 题开始）。「从头播放」保留在 actionbar（讲评页有「重播」，练习页的「从头」是同一语义），但**默认不播**——现在点题号键会立刻出声（Practice.tsx:176 `play(q.from)`），大圆键也是立刻出声。老师想「先定位再讲」时没有安静的方式。改成：题号键只定位（`seek` + 暂停），大圆键从当前位置播。理由：课堂节奏里「先看题再放」是常态；需要「点了就响」时再点一次大圆键即可，多一次点击换来的确定性值得。
- **禁用态要有文字**：`blocked` 时 actionbar 里 `.actionbar__note` 显示原因（`音频还在下载 43%` / `音频不可用：…`），`--warn` / `--bad` 色，14px。理由：`title=` 在触屏上看不到（红线 1）。
- 「核对答案」保留在 actionbar（primary），因为它是练习页的自然下一步；「下一条」第一次出现在练习页（§3.6.7 理由同）。

### 3.5 答案（`src/pages/Answers.tsx`）

**box tree**
```
.frame.frame--app
├─ .frame__head（.kicker + h1「Practice 1 · 答案」+ p「先让学生对照答案自己批改，再进入讲评。」）
├─ .frame__body
│  └─ section.card.pane（单个 pane，和讲评页左栏同一个组件）
│     ├─ .pane-head → .pane-title「题目页（含答案）」+ .zoom-ctl[适应宽度|1.5×|2×]
│     └─ .pane-body → img.shot（width:100%，栏内滚）
└─ .actionbar
   ├─ .actionbar__actions → [回到练习] [开始讲评](primary)
   └─ .actionbar__next → [下一条 ›]
```

**关键决定**
- **整页不滚 + actionbar 贴底**。现在 `.sheet-view{overflow:auto}`（index.css:1640–1643）没有高度约束，878×1145 的学案在 1920 下渲染成 1800×2260，「开始讲评」要滚两屏才出现。改成和讲评页同构：外框定高、pane 内滚、主动作在贴底的 actionbar。理由：这是本次返工里最影响课堂节奏的一处。
- **图片用 `.shot`（`width:100%; height:auto`）+ pane 内滚**，默认「适应宽度」。理由：和讲评页左栏完全一致（同一个类、同一个缩放控件），老师不用学两套。缩放控件加进 pane-head（`.zoom-ctl`），因为答案页正是需要凑近看答案的时候。
- **答案页补 `force-light`**（Answers.tsx:27 现在漏了；实现时按 §1.5 统一挂到 `.app`）。
- 无 `sheet` 时：`.pane-body` 里放 `.empty`「这条练习还没有题目页」+ [回到练习]。

### 3.6 讲评（`src/pages/Review.tsx`）——红线页

#### 3.6.1 box tree
```
.frame.frame--app
├─ .frame__head（固定 64px，单行，永不换行）
│  ├─ .head-title（flex:0 1 380px）→ .kicker「LEAP 5B · CH1」+ h1「Practice 1」
│  └─ .head-grid（flex:1 1 auto，居中，overflow-x:auto）→ button.qkey × N（56×56）
├─ .panes[data-sheet][data-text]（flex:1，min-height:0，grid 5fr/7fr，gap 12px）
│  ├─ section.card.pane.pane-sheet
│  │  ├─ .pane-head → .pane-title「题目页（含答案）」+ button.pane-toggle「收起」
│  │  └─ .pane-body → img.shot
│  └─ section.card.pane.pane-text
│     ├─ .pane-head → .pane-title「听力原文」+ .zoom-ctl + button.pane-toggle「收起」
│     └─ .pane-body → svg.shot（width: zoom×100%）
└─ .actionbar（贴底，min-height 76px）
   ├─ .actionbar__main → Progress + .time-row
   ├─ .actionbar__actions → [‹ 上一题] [▶ 播放 / 暂停 / 再播一遍](primary, 150px) [↻ 重播] [下一题 ›]
   └─ .actionbar__next → [下一条 ›]
```

#### 3.6.2 页头：固定高度，题号键永不换行
现在 `.review-head` 是三组 `space-between + wrap`（index.css:736–742），7 题和 12 题换行不同 → pane 高度每次都不一样；`.next-item` 没有 CSS 规则（只有 Review.tsx:339）。

```css
.frame--app > .frame__head { height: 64px; flex-wrap: nowrap; }
.head-title { flex: 0 1 380px; min-width: 0; }
.head-title h1 { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.head-grid { flex: 1 1 auto; min-width: 0; display: flex; justify-content: center; gap: var(--sp-2); overflow-x: auto; scrollbar-width: none; }
.qkey { flex: 0 0 auto; min-width: 56px; height: 56px; padding: 0 var(--sp-2); font-size: var(--fs-2xl); font-weight: 700; }
```
理由：`overflow-x:auto + flex-wrap:nowrap` 让「题多」不再改变页头高度，pane 高度因此恒定；题号键 28px 数字是 3 米外唯一必须读清的东西。
`.head-title` 的 h1 是**练习标题**（22px），题号由 `.qkey.active`（primary 底 + 28px 数字）表达。理由：审计指出层级倒置——整篇课文标题是 11.5px 的 `.kicker`、h1 却是计数器（Review.tsx:315–321）。现在 kicker 只放「教材 · 单元」，标题升为 h1；「第 N 题 / 共 M 题」不再需要文字，因为题号键已经高亮当前题。`covers` 的「第 1–3 题」信息保留在 `.qkey` 的 `aria-label` 和 `.pane-sheet .pane-title`（改成 `题目页 · 含答案 · 第 1–3 题`）里。

#### 3.6.3 两栏与收起条
```css
.panes { flex: 1 1 auto; min-height: 0; display: flex; gap: var(--sp-3); }
.pane-sheet { flex: 5 1 0; }
.pane-text  { flex: 7 1 0; }
.panes[data-sheet="off"] .pane-sheet,
.panes[data-text="off"] .pane-text { flex-grow: 0; flex-basis: var(--rail); } /* 64px */
.pane { transition: flex-grow 220ms ease, flex-basis 220ms ease; }
```
**用 flex 而不是 grid**：grid 从 `5fr/7fr` 收到固定宽度是两种单位之间的跳变，`grid-template-columns` 没法和固定的窄边一起过渡，收放只能硬切。flex 下 `flex-grow` + `flex-basis` 一起过渡，栏宽是连着的，正文用 `opacity` 一起淡出。

**收起条要能一眼看懂**（`.pane.is-off`）：
- 64px 窄边，不是 118px：竖排一行字足够，多出来的 54px 全留给另一栏。
- `.pane-head` 竖直居中（`flex:1; flex-direction:column; justify-content:center`），标题 `writing-mode: vertical-rl`、`--fs-sm`、`letter-spacing:.18em`、`--muted`，下面一枚 44px 圆形箭头键，指着它原来在的那一侧（左栏 `next`、右栏 `prev`）。
- 收起时 `.pane-body` 必须 `flex:0 0 0; padding:0`，否则正文仍占位，栏头被挤到上半截，竖排标题落不到中线。
- 整条 `.pane-head` 可点（`onClick` 只在 `is-off` 时挂上），鼠标下有 `--primary-soft` 底色；真正的可聚焦控件仍是那枚 44px 按钮。
- ≤1100 叠放时收起条是**横的**：`height:56px`、`flex-direction:row`、标题转回横排、箭头 `rotate(90deg)` 指向下方（或上方）展开。竖排窄边只属于并排布局。

**双收起反转的修法有两层**：
1. **JS 层（主）**：把 `showSheet` / `showText` 两个 state 换成一个 `off: "none" | "sheet" | "text"`（Review.tsx:53–54），收起一栏时强制展开另一栏 → 双收起在状态上不可能发生。
2. **CSS 层（防）**：原 `.panes.sheet-off` / `.panes.text-off` 同权重、后者胜（index.css:1656 / 1660），双收起时会把原文栏压成窄边、空白页头占满宽度。改用 `data-*` 属性选择器，并留 `justify-content: space-between` 兜底。

**竖排标题别用全角括号**：`题目页（含答案）` 在 `vertical-rl` 里括号会转成横的，看着像乱码；标签统一写成 `题目页 · 含答案`、`题目页 · 含答案 · 第 1–3 题`。

#### 3.6.4 播放条（actionbar）
```css
.actionbar { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-3) var(--sp-4);
  min-height: 76px; padding: var(--sp-2) var(--sp-3); border: 1px solid var(--line);
  border-radius: var(--radius); background: var(--surface); box-shadow: var(--shadow-md); }
.actionbar__main { flex: 1 1 320px; min-width: 0; }
.actionbar__actions { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2); }
.actionbar__actions .btn { min-height: 52px; padding: 0 var(--sp-5); font-size: var(--fs-md); }
.actionbar__actions .btn--play { min-width: 150px; font-size: var(--fs-lg); }
.actionbar__next { margin-left: auto; }
.actionbar__note { flex: 1 1 100%; font-size: var(--fs-sm); }
```
**`flex-wrap: wrap` 是必须的**：现在 `.transport`（index.css:937–947）和 `.transport-actions`（954–959）都没有 wrap，≤640 的 `.play-main` / `.transport-actions` 规则（1397–1405）因此失效，五个 52px 按钮被 `.review-wrap{overflow:hidden}` 裁掉。实测（375px 宽）：`.transport` 347px，而 `.transport-actions` 实际占 468px，最后一个「下一题」被裁掉；按钮文字还被挤成两行（高 76px）。两层都加 wrap。
「重听播报段」按钮（Review.tsx:487–491）**保留但降级**：数据里 27 条练习的 `passage.standalone` 全是 false，它从不出现；不删代码（将来会有），只在 actionbar 里排最后。
`.btn.small` 与 `.next-item` 删除（§1.6）。

#### 3.6.5 栏内
- `.pane-head { padding: var(--sp-2) var(--sp-3) var(--sp-2) var(--sp-4); gap: var(--sp-3); }` → 高度 8+44+8 = 60px。
- `.pane-body { padding: var(--sp-3) var(--sp-4) var(--sp-4); overflow: auto; }`
- `.shot { border-radius: var(--radius-xs); background: #ffffff; }`（截图永远白底，保留写死的白）。
- 原文 pane 的 `.zoom-ctl .seg-btn{ height: var(--hit) }`（原来 36px）。

#### 3.6.6 禁用态与加载态
- `blocked` 时 `.actionbar__note` 显示原因（`下载中 43%` / `音频不可用：…`），不靠 `title`。
- 加载（`!content`）：渲染同一个 `.frame--app`，head 用 `.skeleton`（64px），panes 用两个 `.skeleton` 卡片。理由：现在加载态是 `.wrap.wide` + 一句「正在读取内容…」（Review.tsx:262–268），加载完跳成两栏，布局闪一下。

#### 3.6.7 「加回来」清单（每条都要理由）
| 元素 | 决定 | 理由 |
|---|---|---|
| 下一条入口 | **加回**，位置从页头搬到 actionbar 右端 | 每节课结束都要用（讲完这条进入下一条）；放页头会让页头高度随「有没有下一条」变化，放 actionbar 右端固定且不挡题号键 |
| 缓存标签（CacheBadge） | **不加回** | 讲评页播放键上已经有「下载中 43%」，再放一个 pill 是重复信息 |
| 题干卡（`.q-stem` / `.q-options`） | **不加回**，但保留无 `sheet` 时的兜底分支（Review.tsx:371–396） | 27 条练习全都有 `sheet`，题干已经印在题目页截图上；兜底分支只在将来导入一条没有题目页的练习时才会出现 |
| 键盘提示 | **不加回** | 触屏为主，键盘是加分项；提示占地方 |
| 下载提示卡 | **不加回** | 同缓存标签 |

---

## 4. 响应式四档

| 档 | 触发 | 行为 |
|---|---|---|
| **A 默认** | `≥1100px` 且高 `>720px` | 外框 1680；讲评两栏 5fr/7fr；练习两栏（播放器 / 题号键卡）；素材库 5 列（1440 下 4 列）；导入两列（表单 + 说明） |
| **B 窄宽** | `@media (max-width: 1100px)` | 讲评 `.panes` 改上下两段（`.pane{flex:1 1 0}`、`.pane.is-off{flex:0 0 auto}`，保持 index.css:1757–1772）；`.frame--app > .frame__head` 允许换行且**必然两行**（标题一行、题号键一行 `flex:1 1 100%; justify-content:flex-start`）——换行点由宽度决定，不由题数决定，所以页头高度仍然可预测；练习 `.practice-grid` 单列；导入 `.prep-grid` 单列；素材库 3 列；备课室行内动作换行 |
| **C 矮窗** | `@media (max-height: 720px)` | `--frame-pad` 保持 20px，但 `.frame--app{padding-block: var(--sp-3) var(--sp-2); gap: var(--sp-2)}`；`.qkey{height:48px; min-width:48px; font-size:var(--fs-xl)}`（仍 ≥44）；`.frame--app > .frame__head{height:56px}`；`.actionbar{min-height:68px}`、`.actionbar__actions .btn{min-height:48px; padding:0 var(--sp-4)}`、`.btn--play{min-width:140px; font-size:var(--fs-md)}`；`.pane-head{padding:var(--sp-1) var(--sp-3)}`（pane-head 高度降到 52px） |
| **D 手机** | `@media (max-width: 640px)` | `--frame-pad: 14px`；`.frame--page{padding-block: var(--sp-5) var(--sp-10)}`；顶栏 `.topbar-inner{overflow-x:auto}`、导航不换行；素材库 1 列；`.actionbar` 两行（进度 `flex:1 1 100%`，按钮行里 `.btn--play{flex:1 1 100%; order:-1}`）；`.player-card{flex-direction:column}`、`.play-big{align-self:center}`；`.today-row{flex-wrap:wrap}`、`.row-actions{width:100%; justify-content:flex-end}`；`.prep-row{grid-template-columns:1fr}` |

**删除的旧断点**：`@media (max-width: 900px)`（index.css:1344–1360）里的 `.aside-label`（已死）、`.prep-check`、`.check-list`、`.prep-row` 四条规则，全部并入 B / D 档——900 这个宽度在一体机（1920）、笔记本（1440/1536）、平板（1024）之间没有对应设备，留着只会多一处要维护的分支。
**B 档的 1100px 保持不变**（AGENTS.md 定的「≤1100 改成上下两段」）。

---

## 5. 实施清单

### 5.1 死 CSS（可直接删，共约 250 行）

| 选择器 | 行号 | 说明 |
|---|---|---|
| `.line`、`.line .who`、`.line.question`、`.line.active` | 781–811、850–853 | 文字版原文已被 SVG 截图取代（Review.tsx:427–443），无使用者 |
| `.word`、`button.word`、`.word.done/.now/.blank` | 813–848 | 同上 |
| `.line-play`、`.line-play:hover` | 855–873 | 同上 |
| `.text-hidden`、`.text-hidden p` | 875–883 | 同上 |
| `.transcript-card`、`.transcript`、`.text-body .transcript` | 765–779、1574–1578 | 同上（`.text-body` 本身在 Review.tsx:445 还在用，但 `.text-body` 里只剩一个 `.hint`，删掉 `.text-body` 和它的规则） |
| `.review-aside`、`.aside-card`、`.aside-label` | 885–902 | 侧栏已删；`.aside-label` 改名 `.label`（§5.3） |
| `.now-line`、`.now-line.pending`、`.now-head`、`.now-tag`、`.now-who`、`.now-count`、`.now-text`、`.now-gap` | 1504–1560 | 「Where are we now」条已删 |
| `.q-kicker`、`.q-note` | 1441–1447、1482–1486 | 无使用者 |
| `.question-card`（含矮窗块里的那条） | 994–996 | 类已不存在 |
| `.transport-hint`（含矮窗块里的那条） | 1018–1020 | 类已不存在 |
| `.review-head-q`、`.review-head-actions` | 749–763 | 已被 `.frame__head` / `.head-grid` 取代 |
| `.desc` | 432–437 | 无使用者 |
| `--radius-lg` | 34 | 无引用 |
| `.card-add`、`.card-add:hover`、`.card-add.on`、`.card-add .tip`、`.card-add:hover .tip` | 470–519 | 改成 `.btn--add` |
| `.btn.small` | 584–588 | 唯一使用者 `.next-item` 搬走 |
| `.next-item` | 无规则（Review.tsx:339） | 改成 `.actionbar__next` |
| `.tab`、`.tab.on`、`.tabs` | 1141–1163 | 并入 `.seg-btn` 体系 |
| `.stats` | 614–619 | 并入 `.frame__head` |
| `.sheet-view`、`.sheet-img` | 1600–1606、1640–1643 | 答案页改用 `.pane` / `.shot` |
| `.wrap`、`.wrap.wide`、`.practice-wrap`、`.review-wrap`、`.prep` | 250–261、723–734、1165–1171 | 换成 `.frame` 变体（§2） |
| `.review-head`、`.review-head-main` | 736–747 | 换成 `.frame__head` / `.head-title` |
| `.transport`、`.transport-progress`、`.transport-actions`、`.transport-actions .btn`、`.transport-actions .play-main` | 937–970 | 换成 `.actionbar*` |
| `.title`、`.title.small`、`.page-head h1`、`.page-head p`、`.row-head` | 263–298 | 合并成 `.frame__head` + h1 |
| `.practice-actions`、`.practice-actions .wide` | 708–719 | app 页并入 `.actionbar__actions`；备课室/素材库不再使用 |
| `.qstrip`、`.qstrip-row`、`.practice-wrap .hint` | 1582–1598 | `.qstrip` 保留（改卡片），`.qstrip-row` → `.qstrip__row`，`.practice-wrap .hint` 删 |
| `.zoom-ctl`（保留）但 `.zoom-ctl .seg-btn{height:36px}` | 1498–1502 | 高度改 `var(--hit)` |
| `@media (max-width:900px)` | 1344–1360 | 并入 B / D 档 |
| `.topbar{width:calc(100% - 16px)}`（≤640） | 1363–1365 | 删除（§2.5） |
| `.review-wrap .notice`、`.practice-wrap .notice` | 354–357 | 换成 `.frame--app .notice{margin-top:0}` |

**保留但缩小**（不是死代码，是「将来会用」的兜底）：`.q-stem`、`.q-options`、`.q-options li`、`.q-opt-label`、`.question-body`（Review.tsx:371–396 的无 `sheet` 兜底分支）——把这 5 个类压成 12 行，值全部走 token。

### 5.2 合并重复类

| 合并 | 结果 |
|---|---|
| `.title` / `.title.small` / `.page-head h1` | 一个 h1 规则（22px） |
| `.seg-btn` / `.mode-btn` / `.tab` | `.seg-btn` + `.seg-btn--mode` + `.seg-btn--tab`（共用 base） |
| `.qbtn`（讲评题号键）+ `.qbtn`（练习条） | 都改名 `.qkey`（同一个组件，同一套尺寸） |
| `.today-actions`（页头 / 行内） | `.head-actions` / `.row-actions` |
| `.aside-label`（练习分区标签） | `.label`（通用 12px 大写标签） |
| `.pc-row` + `.card-actions` | 一个 `.pc-row` |
| `.sheet-img` + `.shot` | `.shot` |
| `.sheet-view` + `.pane-body` | `.pane-body` |
| `.practice-actions` + `.transport-actions` | `.actionbar__actions` |
| `.notice` 的四个 tone + `.pill` 的四个 tone | 保持（tone 语义不同：notice 是块，pill 是徽标） |

### 5.3 旧 → 新对照表（实现时按此改类名）

| 旧 | 新 |
|---|---|
| `.wrap` / `.wrap.wide` | `.frame` |
| `.practice-wrap` / `.review-wrap` | `.frame.frame--app` |
| `.page-head` / `.row-head` | `.frame__head` |
| `.review-head` / `.review-head-main` | `.frame__head` / `.head-title` |
| `.review-head-q`（死） | `.head-grid` |
| `.review-head-actions`（死） | `.head-actions` |
| `.qgrid` | `.head-grid`（讲评）/ `.qstrip__row`（练习） |
| `.qbtn` | `.qkey` |
| `.qstrip` / `.qstrip-row` | `.qstrip`（+`.card`）/ `.qstrip__row` |
| `.aside-label` | `.label` |
| `.card-add` | `.btn.btn--add` |
| `.card-actions` | （并入 `.pc-row`） |
| `.stats` | `.head-pills` |
| `.transport` | `.actionbar` |
| `.transport-progress` | `.actionbar__main` |
| `.transport-actions` | `.actionbar__actions` |
| `.transport-actions .play-main` | `.actionbar__actions .btn--play` |
| `.next-item` | `.actionbar__next` |
| `.practice-actions` | `.actionbar__actions` |
| `.sheet-view` / `.sheet-img` | `.pane` / `.pane-body` / `.shot` |
| `.tab` / `.tabs` | `.seg-btn--tab` / `.seg-tabs` |
| `.today-actions` | `.head-actions`（页头）/ `.row-actions`（行内） |
| `.prep` | `.prep-grid`（导入）/ `.prep-form` |
| `.title` / `.title.small` | （并入 h1） |
| `.sub` | `.frame__head p` |
| `.muted` | 保留（通用） |
| `.kicker` | 保留（改名会波及 5 个文件，不值得） |
| `.btn.small` | （删除） |
| `.line` / `.word` / `.line-play` / `.text-hidden` / `.transcript*` | （删除） |
| — | 新增：`.frame` `.frame--page` `.frame--app` `.frame__head` `.frame__body` `.head-title` `.head-grid` `.head-actions` `.head-pills` `.row-actions` `.actionbar` `.actionbar__main` `.actionbar__actions` `.actionbar__next` `.actionbar__note` `.btn--add` `.btn--play` `.qkey` `.label` `.empty` `.skeleton` `.skeleton-card` `.skeleton-grid` `.toast` `.seg-tabs` `.prep-grid` `.prep-guide` `.publish` `.count` |

### 5.4 组件层改动（TSX）

| 文件 | 改动 |
|---|---|
| `App.tsx` | `.app` 按 route 挂 `force-light`（§1.5）；顶栏「备课室」加 `.count`；`loadIndex` 暴露 `reload`；`<main>` 加 flex 列类 |
| `Library.tsx` | `.frame--page`；`.btn--add`；骨架屏；空态；`reload` 按钮；页头「去备课室」 |
| `Today.tsx` | `.frame--page`；页头「开始上课」+ 总时长 + 已缓存 x/y；两处两步确认；`.row-actions`；删底部 `.btn.wide` |
| `Prep.tsx` | `available === null` 渲染骨架屏；`.prep-grid` + `.prep-guide`；发布页范围说明 + 待发布清单 + 两步确认；`.seg-tabs` |
| `Practice.tsx` | `.frame--app`；`.practice-grid`；pill 进页头；删空 `.sub`；hint 合并；题号键改「只定位不播」；`blocked` 文字；`useNextItem` |
| `Answers.tsx` | `.frame--app` + `.pane` + `.actionbar`；`force-light`（经 App）；缩放控件；空态 |
| `Review.tsx` | `off` 单 state；`.frame--app` + `.head-title`/`.head-grid`；`.actionbar` + `.actionbar__next`；`blocked` 文字；骨架屏；`.pane.is-off` 标签 |
| `main.tsx` | 内联 style → `.toast` 类（§2.6） |
| `lib/useContent.ts` | 返回 `reload()`（重新 `loadContent` 并清缓存），供错误态「重新读取」 |
| `lib/nextItem.ts`（新） | 从 Review.tsx:226–247 抽出 `useNextItem(id)`（`loadIndex` + `useToday`），练习/答案/讲评共用 |
| `components/ModeSwitch.tsx` | 类名 `.mode-btn` → `.seg-btn--mode`（视觉不变） |

---

## 6. 落地顺序（每步一个可回滚的提交）

每一步都要求：`npm run build` 通过 + `python tools/serve.py` 本地点过一遍 + 截图对一遍 mockup。

1. **token 层**（只改 `index.css` 的 `:root` + 新增 token，暂不改任何规则）——加 `--fs-* / --lh-* / --sp-* / --radius-xs / --radius-full / --hit / --frame-* / --col-*`，删 `--radius-lg`。零风险，先把地基铺好。
2. **死 CSS 清理**（§5.1 表里「可直接删」的部分，约 250 行）——纯删除，视觉零变化（因为无使用者）。单独一步，方便回滚。
3. **页框统一**（§2）：新增 `.frame*` / `main` flex，六页外壳全部换成 `.frame` 变体。**这一步会改变所有页面的宽度和留白**，是最大的一步，单独提交、单独验收（重点看标题左边距是否都是 140px）。
4. **讲评页**（§3.6）：`off` 单 state、`.head-*`、`.actionbar`、收起条标签、`blocked` 文字、骨架屏。红线页，单独一步。
5. **答案页**（§3.5）：`.frame--app` + `.pane` + `.actionbar` + 缩放控件 + `force-light`。
6. **练习页**（§3.4）：`.practice-grid`、pill 进页头、hint 合并、题号键只定位、`blocked` 文字。
7. **素材库**（§3.1）：`.btn--add`、骨架屏、空态、`reload`、页头「去备课室」。
8. **备课室**（§3.2）：页头主动作、总时长、两步确认、`.row-actions`。
9. **素材导入**（§3.3）：骨架屏、`.prep-grid`、发布范围说明 + 两步确认、`.seg-tabs`。
10. **顶栏 + toast + 响应式四档**（§2.5、§2.6、§4）：`.count`、`.toast`、删 900px 断点、`.actionbar` wrap。
11. **最后**：`--font-serif` 的处理——新增一个 6 行的 `.prose`（衬线，`--fs-lg`/`--lh-loose`）作为将来文字版原文的唯一入口，然后删掉 §5.1 表里剩下的 `.line` 系列。理由：AGENTS.md 说「只有原文 `.line` 保留衬线」，而 `.line` 现在没有使用者；留一个入口比留 100 行死规则好。

**每步都不碰** `public/content/*.json`、`public/audio/`、`public/sw.js` 的 `DATA_VERSION`（本规格不改内容数据，缓存版本号不用提）。
