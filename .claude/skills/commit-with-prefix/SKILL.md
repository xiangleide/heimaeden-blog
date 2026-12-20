---
name: commit-with-prefix
description: 检查 HeimaEden 的暂存范围，按改动类型选择验证和提交前缀。用户要求暂存、提交、准备提交或发布时使用。
---

# HeimaEden 提交

1. 查看 `git status --short`、`git diff --stat` 和 `git diff --cached --stat`。保留已有暂存内容，不把其他任务的改动纳入本次提交。仅按明确请求创建备份分支或改写提交。
2. 用下表选前缀，文章阶段见 `docs/article-writing-workflow.md` 附 D。说明优先中文，英文最终版用文章标题。按实际贡献署名，不预填作者。

| diff 主导内容 | 推荐 prefix | 例 |
|---|---|---|
| 中文初稿（阶段 1） | `[draft]` | `[draft] ai-agent-claude-code-cli` |
| 中文定稿（阶段 5） | `[zh-final]` | `[zh-final] ai-agent-claude-code-cli` |
| 英文最终版（阶段 7） | （**无前缀**） | `How to Set Up Claude Code CLI for...` |
| 修复 bug / typo / lint 失败 | `[fix]` | `[fix] a3-frontmatter-toml-syntax` |
| 补 cover / screenshot 资产 | `[asset]` | `[asset] a1-hugo-cf-pages-cover` |
| 改 front matter / 段落润色（无事实增删） | `[polish]` | `[polish] a2-cta-section-clarity` |
| 内容事实性更正（如版本号/配置名错） | `[correction]` | `[correction] a3-PayPal-PII` |
| 仅改 docs/、CLAUDE.md、SOP | `[docs]` | `[docs] article-writing-workflow-附G` |
| 跨多类（无法归一） | **拆 commit**，每个一类一个 | — |

## 按改动选择检查

| 变更 | 提交前检查 |
|---|---|
| 文章 | 逐篇运行 `./scripts/lint-post.sh <path>`。执行 `verify-cross-refs`，有图片时执行 `verify-image-paths`。 |
| 图片 | 核对路径、英文 alt、脱敏结果、宽度及 `./scripts/check-image-size.sh`。封面上限 200 KB，正文图片上限 500 KB，宽度上限 1440 px。 |
| 影响站点输出的内容、布局、配置或资产 | 按 `CLAUDE.md` §3.3.6 用新目录构建。含草稿时另跑草稿构建，禁止生产引用草稿。 |
| 仅说明文档或技能 | 核对路径、链接、示例与规则一致性。 |
| 脚本 | 检查语法并测试受影响的行为。 |

复用相同输入已通过的检查。出错先修复复验，无法修复时明确报告并停止相关提交。提示性警告单列。不要绕过 hooks。

## 暂存、提交与发布

- 用 `git add -- <paths>` 或逐块暂存，检查 `git diff --cached --check` 和实际差异。只要求暂存时到此结束。
- 提交后用 `git log -1 --stat` 和 `git status --short` 核对。保留无关改动。
- 按 `CLAUDE.md` §6 处理推送。未授权时说明只在本地完成。用户已明确授权本次推送且目标清楚时无需重复确认。报告实际执行的检查和结果。
