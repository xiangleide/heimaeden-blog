+++
# D24 [draft] 初稿 — TCM 阶段 2 骨架（仅结构 + 标注位 + 占位；正文事实由用户实操后填，详见 §0 任务 + 每步「留空」标记）
title = "Hugo 图片路径 404：本地 200 / 部署后 404 的 4 层根因与修复步骤"
description = "Hugo `<img src=\"/images/...\">` 在 Cloudflare Pages 部署后 404、本地 hugo server 200 的 4 层根因（render-image 钩子、resources.Get lookup、Page Bundle vs static/）+ 5 步可复制修复。"
date = 2026-08-31T20:00:00Z
draft = true
tags = ["Hugo", "Hugo troubleshooting", "Cloudflare Pages", "Image 404", "render-image hook", "Hugo on Cloudflare Pages"]
categories = ["Static-Site"]
prompt_type = "A"
series = ["Hugo on Cloudflare Pages"]

# Cluster integration per CLAUDE.md §3.8 rule 7（bidirectional single-commit）：
# - Spoke ③ 关联 Hub（content/posts/static-site/hugo-troubleshooting-hub/）+ A1（content/posts/static-site/hugo-cloudflare-pages-pitfalls.md）
# - S1 [en-final] → Hub 反向更新：「pending」→「✅ published」+ cross-link 同步
# - 共享 tag：`Hugo troubleshooting` + `Hugo on Cloudflare Pages`
# - series 同步：`["Hugo on Cloudflare Pages"]`（Hub + A1 + S18 已有）

showToc = true
TocOpen = true

[cover]
    # D24-B 占位 — 阶段 4 zh-final 时由 cover prompt（`docs/cover-prompts/`）生成实图
    image = "images/static-site/hugo-image-path-404-cloudflare-pages/cover.jpg"
    alt = "<cover 占位 — 阶段 4 替换为真实 alt，主题：Hugo resources.Get lookup 4 层路径示意>"

# D24-B 初稿豁免 — 阶段 5 en-final commit 前必须移除此行（CLAUDE.md §3.2）
lint_allow = ["cjk-body"]
+++

> **本文定位**：Hub-and-Spoke V1 拓扑的 **Spoke ③**（Hub §3 cluster 1 · Task #37）。完整 5-cluster 索引与决策树见 [Hugo + Cloudflare Pages Error Cluster Hub]({{< ref "posts/static-site/hugo-troubleshooting-hub" >}})；同主题全景排错见 [A1: 7 traps overview]({{< ref "posts/static-site/hugo-cloudflare-pages-pitfalls" >}})（Traps #3 / #5）。
>
> **D24 同型 bug 锚点**：[`e54c7f0`](https://github.com/xiangleide/heimaeden-blog/commit/e54c7f0) commit 修了 5 篇 published 文章的 cover path（缺 `images/` 前缀导致 render-image.html hook 警告 + production cover 404）。本文聚焦 **body image path** 的同类 4 层根因机制（cover 与 body 走 Hugo 不同 lookup chain）。
>
> **本文结构**：A 档（纯排障型 · `prompt_type = "A"` · soft ≤1200 词 advisory per D24-B）。初稿仅骨架，正文事实由用户实操（TCM 阶段 3）填入。

---

## 引言：问题定义（100 词左右）

<留空 — 由用户实操后写：「在 Hugo + Cloudflare Pages 部署的静态站，body 内 `<img src=\"/images/<cat>/<slug>/x.png\">` 在 production 返回 404，但本地 `hugo server` 返回 200 OK。`sips -g pixelWidth` 显示图片 ≤1440px 合规，`git ls-files` 也确认 tracked。第一直觉：CDN 缓存？刷新？重建？——全部试过都没用。问题不在 CDN，而在 Hugo 的 image lookup chain。」「本文拆 4 层根因 + 5 步修复。」>

---

## TL;DR（前两句话）

- **根因（1 句）**：Hugo 在 production 构建时走 `render-image.html` 钩子的 `resources.Get` lookup，**只识别 `assets/images/<category>/<slug>/` 下的相对路径**；body Markdown 写的 `/images/...` 绝对路径在 `assets/` 目录不存在时即 404。
- **极简修复（1 句）**：把图片从 `static/images/` 移到 `assets/images/<category>/<slug>/`，保持 Markdown 引用 `/images/<category>/<slug>/<filename>.ext` 不变；`hugo --gc` 后 production 路径自动变成 `<category>/<slug>/<filename>_hu_<hash>.webp`。

---

## 前置条件

- Hugo v0.150.0+（v0.150 起 `minify.minifyOutput` 替代顶层 `minify` 配置）
- Cloudflare Pages project（free tier 即可触发）
- macOS / Linux 终端 + `sips` (mac) 或 `identify` (ImageMagick, Linux)
- 浏览器 DevTools Network tab（读 status code + response headers）
- `git` + 已配置 SSH 到 GitHub

---

## 步骤 0：踩坑搜索（实操前必做）

**任务**：动手前先搜一轮社区踩坑，为实操做心理预期。

**搜索关键词模板**：
- `hugo image 404 production local 200`
- `hugo render-image html not found under assets`
- `hugo resources.Get not finding image`
- `hugo cover image 404 cloudflare pages`
- `hugo static vs assets image path`

**来源白名单**：
- GitHub Issues：`gohugoio/hugo` 仓库 + 当前博客仓库 `xiangleide/heimaeden-blog` issues
- Hugo Discourse（discourse.gohugo.io）
- Reddit：`r/Hugo`、`r/CloudFlare`、`r/webdev`
- Cloudflare Community

**输出**：3-5 条最常见的踩坑 + 来源链接。

**为什么**：
1. 实操时对可能的坑有心理预期（避免重复踩 D24 cover path bug）
2. 实操顺利时 → 这些坑进入「已知问题与社区报告」段
3. 实操遇到坑时 → 已有搜索上下文，节省调试时间

---

## 步骤 1：复现 404 — production HTML 检查

<留空 — 用户实操后填：精确命令 + 输出>

📸 **截图标注位**（步骤 1）：
- **位置**：浏览器访问 production `https://<your-domain>/posts/<slug>/`，DevTools Network tab 过滤 `Img`，找到目标图片
- **脱敏要求**：URL 中如有真实域名需要打码（避免泄漏站点信息）
- **文件命名**：`step-1-production-404-devtools.png`
- **放哪**：`assets/images/static-site/hugo-image-path-404-cloudflare-pages/step-1-production-404-devtools.png`

> 📎 真实 log 块占位（不删减不美化）：
> ```html
> <img src="/images/static-site/hugo-image-path-404-cloudflare-pages/cover.jpg" alt="...">
> ```
> ```bash
> $ curl -I https://<your-domain>/images/static-site/hugo-image-path-404-cloudflare-pages/cover.jpg
> HTTP/2 404
> content-type: text/plain
> ```

---

## 步骤 2：本地 200 对照 — 排除 CDN 缓存嫌疑

<留空 — 用户实操后填：`curl -I http://localhost:1313/...` 输出 + 截图>

📸 **截图标注位**（步骤 2）：
- **位置**：本地 `hugo server` 运行后浏览器同 URL
- **脱敏要求**：URL 中如有 localhost port 可保留
- **文件命名**：`step-2-local-200-devtools.png`
- **放哪**：`assets/images/static-site/hugo-image-path-404-cloudflare-pages/step-2-local-200-devtools.png`

> 📎 真实 log 块占位：
> ```bash
> $ curl -I http://localhost:1313/images/static-site/hugo-image-path-404-cloudflare-pages/cover.jpg
> HTTP/1.1 200 OK
> Content-Type: image/jpeg
> Content-Length: 111418
> ```

---

## 步骤 3：定位 image 实际位置 — `git ls-files` + `sips`

<留空 — 用户实操后填：`git ls-files assets/images static/images` + `sips -g pixelWidth -g pixelHeight <file>` 输出>

📸 **截图标注位**（步骤 3）：
- **位置**：终端输出截图，覆盖 `git ls-files` + `sips` 两条命令
- **脱敏要求**：本地路径可保留
- **文件命名**：`step-3-git-ls-files-and-sips.png`
- **放哪**：`assets/images/static-site/hugo-image-path-404-cloudflare-pages/step-3-git-ls-files-and-sips.png`

> 📎 真实 log 块占位（关键判断点：图片在 `static/images/` 而非 `assets/images/`）：
> ```bash
> $ git ls-files | grep "images/static-site/hugo-image-path-404-cloudflare-pages"
> static/images/static-site/hugo-image-path-404-cloudflare-pages/cover.jpg
> $ sips -g pixelWidth -g pixelHeight static/images/static-site/hugo-image-path-404-cloudflare-pages/cover.jpg
> /Users/.../cover.jpg
>   pixelWidth: 1200
>   pixelHeight: 630
> ```

---

## 步骤 4：移动 + 重写 — `static/` → `assets/images/` + render-image 钩子

<留空 — 用户实操后填：
1. `git mv static/images/<cat>/<slug>/ assets/images/<cat>/<slug>/`
2. Markdown 引用 `![alt](/images/<cat>/<slug>/<filename>.ext)` 保持不变（**绝对路径由 render-image 钩子处理**）
3. `hugo --gc --printPathWarnings` 验证
4. `hugo --gc` 后 `ls public/images/<cat>/<slug>/` 检查 fingerprinted 变体是否生成
>

📸 **截图标注位**（步骤 4）：
- **位置**：步骤 4 完成后的 `ls public/images/<cat>/<slug>/` 输出 + 浏览器 production 重新加载截图
- **脱敏要求**：本地路径可保留
- **文件命名**：`step-4-mv-and-hugo-gc-verified.png`
- **放哪**：`assets/images/static-site/hugo-image-path-404-cloudflare-pages/step-4-mv-and-hugo-gc-verified.png`

> 📎 真实 log 块占位：
> ```bash
> $ git mv static/images/static-site/hugo-image-path-404-cloudflare-pages/cover.jpg \
>          assets/images/static-site/hugo-image-path-404-cloudflare-pages/cover.jpg
> $ hugo --gc --printPathWarnings
> # 无 render-image warning → 路径已正确解析
> $ ls public/images/static-site/hugo-image-path-404-cloudflare-pages/
> cover.jpg
> cover_hu_61afbb4d096c62c6.webp    # fingerprinted 变体
> ```

---

## 步骤 5：commit + 部署 + 二次验证

<留空 — 用户实操后填：
1. `git add assets/images/...`
2. commit + push（注意 §D4 第七次铁律：local commit OK，push 等用户 ack）
3. CF Pages rebuild 完成后再次 `curl -I` production URL
4. 浏览器清缓存 + 硬刷新验证
>

📸 **截图标注位**（步骤 5）：
- **位置**：CF Pages 部署日志截图 + production URL 200 OK 截图
- **脱敏要求**：CF dashboard URL 含 account ID 可打码
- **文件命名**：`step-5-cf-deploy-and-verify.png`
- **放哪**：`assets/images/static-site/hugo-image-path-404-cloudflare-pages/step-5-cf-deploy-and-verify.png`

> 📎 真实 log 块占位：
> ```bash
> $ curl -I https://<your-domain>/images/static-site/hugo-image-path-404-cloudflare-pages/cover_hu_61afbb4d096c62c6.webp
> HTTP/2 200
> content-type: image/webp
> ```

---

## 已知问题与社区报告

<留空 — 用户 §0 搜索结果填入 + 实操中遇到的新坑>

预期会收录的社区坑（待验证）：
1. `hugo --gc` 不清理 public/ 同名 stale 文件（D17 已修 S18 spoke）
2. render-image 钩子路径与 `static/` 直接复制冲突（同类型 D24 e54c7f0 已修）
3. CF Pages preview branch 与 production 共享 SSL/TLS 导致 redirect 环（Hub cluster §4）
4. 大图（>1440px）被 srcset 兜底但 size 未优化（D20 image-size 治理）

---

## 结论

<留空 — 用户实操后写：
1. 总结：4 层根因（render-image 钩子 + resources.Get lookup + Page Bundle vs static/ + fingerprinted cache-bust）
2. 指向 Hub：[Hugo + Cloudflare Pages Error Cluster Hub]({{< ref "posts/static-site/hugo-troubleshooting-hub" >}}) — 完整 5-cluster 索引 + 决策树
3. 指向同型 A1：[A1: 7 traps overview]({{< ref "posts/static-site/hugo-cloudflare-pages-pitfalls" >}}) Traps #3 / #5 同主题
4. 指向 S18：[S18: dev server stale drafts]({{< ref "posts/static-site/hugo-draft-stale-dev-server-fix" >}}) — 同一 production 路径族的相邻坑
>

---

## 附录 A：4 层根因机制图解

<留空 — 阶段 4 zh-final 时由 cover prompt 生成机制图（resources.Get → assets/ → render-image → fingerprinted）>

---

## 附录 B：cross-link 索引（[en-final] 时同步）

- **Hub 反向更新**：[Hugo + Cloudflare Pages Error Cluster Hub]({{< ref "posts/static-site/hugo-troubleshooting-hub" >}}) L35 / L75 / L111-117 / L144 / L167 — 「pending」→「✅ published」
- **A1 同主题**：[A1: 7 traps overview]({{< ref "posts/static-site/hugo-cloudflare-pages-pitfalls" >}}) Traps #3 / #5
- **S18 邻近坑**：[S18: dev server stale drafts]({{< ref "posts/static-site/hugo-draft-stale-dev-server-fix" >}}) — `hugo --gc` 不清同名 stale
- **共享 tag 校验**：本文 + Hub + A1 + S18 都有 `Hugo troubleshooting` tag
- **共享 series 校验**：本文 + Hub + A1 + S18 都有 `series = ["Hugo on Cloudflare Pages"]`