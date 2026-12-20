# CLAUDE.md — HeimaEden Project Auto-Loaded Instructions

Updated 2026-12-18. See [README.md](README.md) for the studio overview and maintenance guide. The collapsed blog-era roadmap is historical. [Content-Agent-TCM.md](Content-Agent-TCM.md) covers the article workflow.

## 1. Project Identity

- **Site** — [HeimaEden](https://heimaeden.com/), an independent software and games studio. Hugo and PaperMod generate the English site for Cloudflare Pages. Keep `locale = "en-us"` and `hasCJKLanguage = false`.
- **Products** — ClassSnip and TabDock are Chrome extensions. Payout Reconciler is a Shopify app. This repo hosts their public pages, demos, support material and a browser-only CSV tool. Extension code, licensing services and the Shopify backend live in separate projects.
- **Games and articles** — Quackfall has a preview gallery. Engineering articles and product guides help readers solve specific problems. Article rules below apply to editorial work.

## 2. Directory Map

| Area | Files |
| --- | --- |
| Homepage, product catalog and navigation | `layouts/home.html`, `layouts/products.html`, `layouts/_partials/products-catalog.html`, `layouts/_partials/header.html`, `hugo.toml` |
| Product pages and demos | `static/classsnip/`, `static/tabdock/`, `static/payout-reconciler/` |
| Free tools and games | `layouts/tools.html`, `static/payout-reconciler/tool/`, `content/games.md`, `layouts/games.html`, `assets/images/games/` |
| Product support and policies | Shopify app in `static/support/` and `static/privacy/`, extension policies under each extension folder, site policies in `content/legal/` |
| Articles and imagery | `content/posts/{static-site,remote-payment,ai-agent}/`, `assets/images/`, `layouts/_markup/render-image.html`, `static/images/og-default.png` |
| Site styling and theme | `assets/css/extended/`, `layouts/partials/extend_head.html`, `themes/PaperMod/` |
| Discovery and measurement | `layouts/sitemap.xml`, `static/_redirects`, `data/signals.json`, `assets/studio-count.js`, `scripts/studio-report.py` |
| Editorial checks | `scripts/lint-post.sh`, `scripts/optimize-image.sh`, `scripts/redact-image.sh`, `scripts/check-image-size.sh` |

Check the homepage, catalog and relevant static pages together for changes to pricing, store links or launch status. For Shopify permissions, compare the privacy page with the app configuration and launch documents in ShopifyProjects.

---

## 3. HARD CONSTRAINTS

### 3.1 Front Matter
- **Syntax**: `+++` TOML only. Never YAML (`---` / `title: foo`).
- **Assignments**: use `=`, never `:`.
- **Required fields**:
  - `title` (string)
  - `date` (datetime — **must be in the past**, never future; future dates silently hide the post in production)
  - `draft` (bool, `true` for work in progress, `false` for release-ready English posts)
- **Recommended fields**:
  - `description` (≤ 160 chars, used as SEO meta)
  - `tags`, `categories` (arrays)
  - `slug`
  - `toc = true` (any post > 500 words)
  - `cover.image` + `cover.alt` (every post must have a cover image)

### 3.2 Content Body
- **Final-published language**: English only. No CJK characters, no Chinese punctuation in any `.md` body that ships.
- Chinese drafts use `draft = true` and top-level `lint_allow = ["cjk-body"]` before any TOML tables. Remove the exemption and validate the English text before marking the post ready. Keep historic exemptions limited to their original files.

### 3.7 PaperMod Toggle-Key Trap (read once, never forget)
- PaperMod's theme-toggle gating reads **`disableThemeToggle`** (inverted), NOT `showThemeToggle`.
- The relevant template predicates are `{{ if (not site.Params.disableThemeToggle) }}` in `header.html`, `footer.html`, and `head.html`.
- **Correct config**: `disableThemeToggle = false` inside `[params]`.
- Setting `showThemeToggle = true` is a NO-OP — PaperMod never consults it.
- Combined with `[params.assets] disableSRI = true` to keep the inline click handler alive across Cloudflare Pages builds.
- **Heading hierarchy**: title is H1 (rendered by theme). Body must start at H2. No orphan H1.
- **Tone**: factual + first-person-conversational. No SEO-spam phrases ("ultimate guide", "you won't believe").
- **Length**: long-form posts ≥ 800 words, contain at least 2 real screenshots or code blocks.

### 3.3 Images
- **Path format**: `/images/<filename>.ext` — leading slash, **never** include `static/`. Article-specific images **must** be prefixed with category and article slug (see §3.3.1).
- **Alt text**: every image must have non-empty alt.
- **Source whitelist**: Unsplash, Pexels, self-captured screenshots. Never Google Images hotlink.

#### 3.3.1 Storage layout (added 2026-08-16, D5) — put the file in the right place

| Kind | Directory | Why |
|---|---|---|
| **OG / social card** (`og-default.png`) | `static/images/` | Social scrapers handle WebP unreliably and need a stable, non-fingerprinted URL. **Never move this to assets/.** |
| **Content screenshots** | `assets/images/<category>/<article-slug>/` | Hugo can only read dimensions / re-encode files under `assets/`. Per-article subdirectory keeps ownership unambiguous (delete article → delete folder → zero orphans). |

**Path naming convention** (apply to both directory layout and Markdown reference):

| Scope | Directory | Markdown reference |
|---|---|---|
| **Article-specific** (default) | `assets/images/<category>/<article-slug>/<purpose>.png` | `/images/<category>/<article-slug>/<purpose>.png` |
| **Shared across articles in same category** | `assets/images/<category>/<purpose>.png` | `/images/<category>/<purpose>.png` |

`<category>` is the lowercase-hyphenated form of the front-matter `categories[0]` value. `<article-slug>` matches the article's directory name under `content/posts/`.

**Example**: an image used only by `content/posts/static-site/static-blog-setup-guide.md` lives at `assets/images/static-site/static-blog-setup-guide/foo.png` and is referenced as `![alt](/images/static-site/static-blog-setup-guide/foo.png)`.

The render hook (`layouts/_markup/render-image.html`) does a straight `resources.Get` lookup — no category inference. If the article references a path that doesn't exist under `assets/`, the build will warn and serve the image unprocessed (no WebP, no `width`/`height`). **A build with `render-image` warnings is broken — fix the path, don't ignore it.**

Do **not** hand-write `<img>` tags in Markdown.

#### 3.3.2 MANDATORY: optimize before `git add`

**Any new screenshot MUST pass `./scripts/optimize-image.sh` before being staged.** Width ceiling **1440px** (2× PaperMod's ~720px content column; anything beyond is invisible to every user).

```bash
./scripts/optimize-image.sh            # resize assets/images/ in place
./scripts/optimize-image.sh --check    # verify only, exit 1 if oversized
```

**Rationale — this rule is non-negotiable**: Git cannot delta-compress binaries. Every commit of an oversized PNG stores a **full new blob permanently**; screenshot posts get re-cropped often, so the waste compounds. Unlike a bad line of code, this **cannot be fixed by a later commit** — only by rewriting history (`git filter-repo`). Optimize up front or pay forever.

**Before staging**: when the user says screenshots are in place, run `optimize-image.sh` **automatically before staging** — do not wait to be asked.

#### 3.3.3 Do NOT hand-optimize for the web

WebP conversion, `width`/`height`, `loading="lazy"`, and `fetchpriority` are all emitted at build time by `layouts/_markup/render-image.html`. Never duplicate this in Markdown, in the script, or via external tools. `sips` cannot output WebP anyway; Hugo extended does it natively.

Build-time warnings from that hook (`render-image: "..." not found under assets/`) mean a **broken image link** — treat as an error, not noise.

#### 3.3.4 MANDATORY: redact PII before commit (added 2026-08-16, D5)

Any screenshot containing UI that surfaces account-level data MUST pass `./scripts/redact-image.sh` **before `git add`**. Once PII (email, ID number, card tail, phone, full name, account number) reaches the public CDN, there is **no recall** — the value is permanently in the wild.

Follow `.claude/skills/redact-image/SKILL.md`. Keep originals outside the repository. When redaction is requested, produce and verify a local copy using opaque masks. Resolve uncertain coverage with the user and obtain visual sign-off on the sanitized result before adding it to site assets. Reuse that approval for the same file.

#### 3.3.5 MANDATORY: pre-publish file-size audit (added 2026-08-29, D20)

**Every image committed to `assets/images/` MUST pass `./scripts/check-image-size.sh` before `git push`.** Width (≤1440px, §3.3.2) and file-size are **two separate ceilings**: `sips` can resize a PNG without re-compressing it, leaving a 1440px image weighing 1.3MB — exactly what happened to S18's cover before D20 (`132KB source → 1.3MB after resize-only optimize`).

**Thresholds** (single source of truth — `scripts/check-image-size.sh` enforces the same numbers):

| Asset kind | Warn at | **ERROR at** |
|---|---|---|
| `cover.*` (hero / OG image) | 150 KB | **200 KB** |
| body screenshots | 350 KB | **500 KB** |

**Rationale**:

- **Cover** is loaded eagerly on every page view AND embedded as the OG share card. The PaperMod `cover.html` template (line 37) uses `Resize "%sx"` with **no format flag**, so the srcset fallback is the SOURCE asset — a 1.3MB source produces a 1.3MB largest variant. Affects LCP and Twitter/LinkedIn preview load.
- **Body** images are lazy-loaded (`render-image.html` line 52 sets `loading="lazy"`), so the budget is higher. 500KB is still painful on 4G; prefer ≤ 350KB when possible.
- **Hugo's build pipeline does NOT re-compress source PNGs**. Only resizing happens. Compression must happen at the SOURCE asset layer — exactly the layer this rule targets.

**Workflow**:

```bash
# 1. Run the gate (exit 1 if any image over error threshold)
./scripts/check-image-size.sh

# 2. If something fails, compress the listed PNG in place:
python3 -c "from PIL import Image; import sys
img = Image.open(sys.argv[1])
img.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE
    ).save(sys.argv[1], 'PNG', optimize=True, compress_level=9)" path/to/file.png

# 3. Re-run the gate until clean.
./scripts/check-image-size.sh
```

256-color palette quantization is **visually lossless** for flat-vector illustrations and AI-generated covers (verified on S18 cover, see `96a48f2`). For dense UI screenshots where 256 colors introduce visible banding, fall back to `lossless=True` optimize + `compress_level=9` (gives ~15-20% reduction) — but this is the exception, not the default.

**Dependencies**: `python3` + Pillow (`pip3 install --user Pillow`). Already required by `redact-image.sh` (§3.3.4), so no new install.

**Before staging**: when adding a new image to `assets/images/`, run `check-image-size.sh` **automatically before staging** — do not wait to be asked. Mirror the same duty for `optimize-image.sh` (§3.3.2). The two scripts are **complementary, not redundant**: `optimize-image.sh` enforces pixel width, `check-image-size.sh` enforces file size.

#### 3.3.6 Clean preview

For renamed or removed assets, build to a fresh destination and verify the new path exists and the old path is absent. Existing `public/` can contain stale copies. Use a separate directory for draft previews.

```bash
preview=$(mktemp -d) && hugo --destination "$preview"
```

### 3.4 Links
- **Internal**: shortcode `{{< ref "path/to/page" >}}`. Never hand-typed absolute paths between own content.
- **External** with `target="_blank"`: must include `rel="noopener"`.
- **Affiliate**: **must** be wrapped — never raw `<a href>`. Use shortcode (to be defined in `data/affiliates.toml`).
- **FTC proximity disclosure**: every affiliate link in body must be immediately followed by inline `(affiliate link)` marker.

### 3.5 Code Blocks
- Always specify language (` ```bash ` not bare ` ``` `).
- Lines > 40: wrap in `<details><summary>Show full output</summary>...</details>`.

### 3.6 Filename Conventions (new files)
- Kebab-case only: `my-new-post.md`. No PascalCase, no spaces, no curly apostrophes in filenames.

### 3.8 Article Writing Collaboration SOP (added 2026-08-15, D4)

Hard rules when writing English long-form posts (≥800 words). Violation = content-farming anti-pattern (Google HCU risk).

1. **AI does not write first-person experience in 初稿**. First-draft tone must be step-by-step 操作清单 ("步骤 1：打开 X..."), NOT "I went through this debugging marathon...". First-person ONLY appears in 第二版, AND only when user has hands-on fact basis to back it up.
2. **Topic recommendation**. When asked for ideas, review the product guides, existing articles and three most recent posts. Identify a concrete reader problem and what evidence or working example can answer it. Use archived topic lists for background.
3. **Real content screenshots only**. AI does NOT use Unsplash/Pexels as content screenshots (those are for cover images only, per §3.3). Content screenshots MUST come from user's hands-on operation. 初稿必须标注截图位（位置 + 脱敏 + 文件命名规范）。
4. **Affiliate placeholders**. Where relevant, mark `[联盟-占位 platform]` in the Chinese draft and explain the benefit and disclosure. Verify any offer before publication (§3.4).
5. **Translation is 字面对应, not 改写**. 翻译时：AI 不增删任何事实, 不改写用户原话, 仅做字面对应 + 地道英语表达 + SEO 结构。
6. **Cross-reference facts must have explicit anchors** (added 2026-08-16, D5). AI 起草时, 凡涉及**跨文章 / 跨工具 / 跨阶段**的事实性 cross-reference (e.g. "AdSense 收款可直接复用 PayPal 通道"), 必须能在以下任一锚点直接验证: (a) 用户本会话口述; (b) `CLAUDE.md` / `README.md` / `docs/*.md` 已有记录. **无锚点 → 必须用占位语**（如 "详见 XXX 文章" / "[待确认：YYY]"）, **绝不写结论句**. Violation = 凭空添加 cross-reference 关系, 与 rule 5 同等严重 (内容农场反模式).
7. **Cluster integration before [zh-final]** (added 2026-08-30, D21). Before [zh-final] commit, scan existing articles in same `categories` + last 30 days for cluster opportunity. If ≥2 articles share topic (keyword / persona / workflow 连续性):
   - (a) Mutual `{{< ref "posts/<cat>/<slug>" >}}` cross-references in body — only where narrative relationship actually exists (no decoration-only refs)
   - (b) `series = ["<Series Name>"]` front matter on **BOTH** articles — **AND** `hugo.toml [taxonomies]` MUST declare `series = 'series'`. Without this declaration, the field is **completely inert** (no `/series/<name>/` term page generated, PaperMod ignores it, rule 7 (b) silently broken). This is a **silent** bug: build succeeds, refs resolve, but the term page is missing from `public/series/`. Trigger: D23 #34 — Y1↔A2 cluster integration (D21 `7d2cdee`) was inert until D23 `b037426` added the taxonomy declaration. **Standard practice: every new `series = [...]` front matter addition MUST be paired with a `hugo.toml [taxonomies]` check.**
   - (c) Shared tag on **BOTH** articles (e.g. `"Claude Code Pipeline"`)
   - (d) **Bidirectional** — partner article updated in same `[polish]` commit; a one-sided cluster is a hidden bug

   Verify draft and production builds in separate destinations (§3.3.6). **CRITICAL**: production `hugo --gc` (without `--buildDrafts`) with any `{{< ref >}}` pointing to a `draft = true` partner **FAILS** with `REF_NOT_FOUND` — not a warning, this **breaks CF Pages deploy**. Refs to draft partners MUST be deferred until partner's `draft` flag flips to `false`. Trigger: D23 — A1/S18 → Hub `{{< ref >}}` had to be deferred to #35 because Hub was draft. Integration SOP: see `docs/article-writing-workflow.md §5.2.2`.

Full editorial workflow + 联盟预留格式 + 截图标注格式 + commit 边界：see `docs/article-writing-workflow.md`.

> **D4 lesson**: B1 长文 #1 (`commit 4b8a8ea`) was reverted (`commit bc9a369`) because AI fabricated first-person debugging experience. This SOP exists to prevent recurrence.
> **D5 lesson**: A3 扩写 (D5 第七次 commit 序列) 文末 AI 写了 "AdSense 收款可直接复用同一 PayPal 通道" — 这是无锚点 cross-reference 凭空结论, 实际收款走 WorldFirst (万里汇) 不是 PayPal. 用户当场指出后修正 + 加模糊化 6 处凭印象数字. 触发本条 rule 6 建立.
> **D21 lesson**: Y1 ↔ A2 聚簇集成时发现 — A2 §2.4 / §6 早有 mock-reader-feedback skill narrative 提及（commit `7d2cdee` D10 已建立），但**正文用 plain text 而非 `{{< ref >}}` shortcode** — 渲染后是 broken link（HTML 看不到 `[claude-code-editorial-pipeline]` 这种 anchor）。同时 Y1 + A2 front matter 都缺 `series = [...]` + 共用 tag。集群信号存在但缺失形式化集成。触发本条 rule 7 建立。
> **D23 lesson**: rule 7 末段原写「draft partner acceptable during transition」与实测不符 — `hugo --gc`（无 `--buildDrafts`）实际**报错**（`REF_NOT_FOUND`，非 warning）阻断 CF Pages 部署。同时 D21 A2↔Y1 集群所加 `series = ["AI Agent"]` **完全惰性**（`hugo.toml [taxonomies]` 未声明 series），`/series/ai-agent/` term 页从未生成。两条 bug 均于 D23 commit `b037426` 修复：推迟 A1/S18 → Hub refs 到 #35 + `hugo.toml` 加 `series = 'series'`。触发本条 rule 7 末段事实修正 + (b) 行 inline 约束建立。

### 3.9 会话默认语言 (added 2026-08-16, D5) — 铁律

与用户的所有对话、AskUserQuestion 选项、说明性 prose、错误消息默认使用**中文**。这是项目的交流约定，**与文章 body 语言无关**（§3.2 仍然要求 ship 的 `.md` body 是英文）。

**适用范围**：
- ✅ 助手回复、提问、解释 → 中文为主
- ✅ AskUserQuestion 选项 label / description → 中文
- ✅ 错误诊断、验证报告、commit 建议 → 中文
- ✅ 工作区状态汇报、文件改动总结 → 中文

**保留英文**（专业术语按惯例）：
- 技术名词：Hugo, PaperMod, Cloudflare, PaperMod toggle key, WebP, lazy-loading, fetchpriority, TOML, front matter, PII, CSP, SRI 等
- 代码块、文件路径、commit message、git 命令
- 引用官方英文文档片段时保持原文
- 用户口述的英文术语（如 "lint-post" 之类的脚本名）保持原名

**触发历史**：用户于 D5 2026-08-16 明确要求 "转化成中文选项，后续与你的对话都以中文为主，记录到铁律中"，此前 Claude 一直默认英文造成用户阅读成本。

---

## 4. FORBIDDEN PATTERNS

- ❌ YAML-style front matter (any `:` in front matter)
- ❌ Future-dated `date` field
- ❌ Direct image references without leading `/` or with `static/` prefix
- ❌ Committing a screenshot wider than 1440px (see §3.3.2 — irreversible repo bloat)
- ❌ Committing an image over the file-size ceiling (cover > 200 KB / body > 500 KB; see §3.3.5)
- ❌ Putting content screenshots in `static/images/`, or moving `og-default.png` out of it (see §3.3.1)
- ❌ Hand-written `<img>` tags in Markdown (bypasses the render hook → loses WebP/lazy/dimensions)
- ❌ Committing a screenshot with visible PII (see §3.3.4 — no recall once public)
- ❌ CJK characters in any shipped `.md` body or alt text
- ❌ Affiliate `<a>` without shortcode wrap and proximity disclosure
- ❌ Bypassing the TCM SOP (e.g. manually pushing to `main` without `lint-post.sh` passing)
- ❌ Running `rm -rf public`, `rm -rf resources`, `git push --force`, `git reset --hard` without explicit user instruction

---

## 5. WORKFLOW ANCHORS (look here FIRST)

| Question | Go to |
|---|---|
| "What does the studio offer?" | `README.md` → 产品与入口 |
| "What changed recently?" | Local Git history and the affected product’s launch tracker |
| "How do I run TCM stage X?" | `Content-Agent-TCM.md` |
| "How do I write a new long-form post?" | `docs/article-writing-workflow.md` (editorial workflow) |
| "Is this hard rule?" | this file (§3) |
| "Where do I update product information?" | `README.md` → 维护指南 |
| "Local `hugo server` shows 404 for newly-added images?" | `docs/dev-server-baseurl.md` — `--baseURL http://localhost:1313/` override required |

### Checks by change

- Posts require `./scripts/lint-post.sh <post>` and checks on affected links and images. Check image size and width before staging site images (§3.3).
- Build the site for changes affecting rendered output. Test drafts separately with `--buildDrafts`. Production must build without draft-only links. Reuse checks on unchanged inputs.
- For documentation and instruction edits, check content, paths and examples. Consult the roadmap for planning decisions.

---

## 6. AUTHORIZATION

- Stage only task files. A request to stage stops before commit. Local commits do not authorize publication. Push only with explicit approval for the intended changes and target. A clear push request suffices within its scope. Force pushes require separate explicit authorization.
- Require explicit instructions for deleting build directories, discarding changes or branches, Cloudflare writes and edits under `themes/PaperMod/`. Keep unrelated work intact.

---

## 7. KNOWN ISSUES (live log, append-only)

Entries get added by `/scripts/ingest-fail.sh` (manual for now) when something breaks.
Format:
```
- [YYYY-MM-DD] symptom → root cause → fix (path:line)
```

Use the relevant project tracker for current issues. README section 六 records the earlier blog phase.

---

## 8. Open questions

Use the relevant project rule and existing evidence first. Proceed with reversible local work. Ask once when missing facts or authorization affect the outcome.
