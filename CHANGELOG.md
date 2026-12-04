# 更新日志

## 2.0.3

- 文档工程化：新增 [安装与更新说明](docs/INSTALL.md)、[开发与维护指南](docs/MAINTAINER.md)、[GreasyFork 上架与源同步](docs/GREASYFORK.md)，重写 README 的安装、更新、发版与踩坑速查。
- 真实浏览器测试：`npm run test:e2e` 默认使用本机 Edge **有头模式**，只有显式设置 `E2E_HEADLESS=1` 才无头；避免用无头结果下最终结论。
- 明确 20 条历史踩坑：jsDelivr `@main` 缓存、GF `@require` SHA、浅克隆构建、函数型规则、弯引号、查询限定符、`li.mt-2`、`data-content`、`documentElement` 时序、TM 权限等。
- 仓库工程化：新增自动补建 v2 Release 的工作流（附件含精简版/完整版）、Issue/PR 模板、贡献指南、安全策略、`.gitattributes`（强制 LF）、`.editorconfig` 与 Dependabot。
- 无翻译行为变更；版本递增用于同步文档、GF 源同步和安装说明。

## 2.0.2

- 修复 jsDelivr `@main` 分支解析缓存长期陈旧导致安装/自动更新拿到 1.0.0 的问题：脚本更新地址、词库同步地址、安装链接全部改为按 tag 解析的 `@latest`。
- 运行时词库同步优先 `@latest`，`@main` 仅作最后回退；每次发版打 tag 后即可生效。
- 同步更新 README 的安装链接与更新链路说明。

## 2.0.1

- 修复登录态仓库侧栏可能被 `li.mt-2` 忽略规则整体跳过的问题（Releases / Packages / Contributors / Languages）。
- 补充 `Pin / Unpin / Pin to profile`、`Edit repository details`、`x characters remaining` 等文案；`Edit repository details` 改为更准确的「编辑仓库详情」。
- 页面根节点写入 `data-ghc-version`，控制台启动日志输出实际脚本版本与词库版本，便于确认是否真的运行在 2.0.1 而不是旧缓存。
- 搜索限定符（`is:issue`、`state:open`）保持原文，不再被翻译。

## 2.0.0

引擎重写，针对「效果不满意 / 覆盖率不足 / 替换延迟 / 不能自动同步」四个问题：

- **即时翻译**：`document-start` 监听整个文档，解析中的节点在首次绘制前替换；移除等待 React 空闲和 800/1600/3000ms 定时补翻；React 回写英文后由观察器即时补翻。
- **全站词库兜底**：构建时提取上游 289 个页面中译法一致的约 1.4 万条词条为全局词库；页面差异 1,700 余条按页面优先；6,006 条正则规则按页面 + 公共生效。
- **译法修正层**：新增 `src/overrides.json`，修正 `Unstar`、`Notifications` 等错译，补充新版 React 全局导航、仓库操作栏、探索/搜索页等 160 余条缺失文案。
- **更广的处理面**：属性（placeholder / title / aria-label / data-confirm 等）、`relative-time` Shadow DOM、Turbo 软导航、history pushState 导航、页面标题。
- **词库自动同步**：运行时每 6 小时从 jsDelivr 拉取 `dist/dict.js`，带缓存与多 CDN 回退；更新后立即重扫当前页。
- **自动发版链路**：GitHub Actions 每 6 小时同步上游词库、递增版本、重建产物，并以 `dict-sha.txt` 固定 `@require` 的 commit SHA。
- **构建/测试**：`build.mjs` 生成归一化词库、精简版、完整版；`tests/engine.test.mjs` 覆盖翻译、属性、标题、动态节点、回写补翻、页面切换等场景。
- **界面**：脚本菜单增加汉化开关、词库版本/检查更新、未翻译词条收集与导出、清除词库缓存。

## 1.0.0

首个发布版本：基于上游词库 `1.9.4.4-2026-09-11` 打包，新增自包含构建与构建脚本。
