# GitHub 汉化脚本 v2

[![Release](https://img.shields.io/github/v/release/FVsonar/github-chinese?display_name=tag&label=release)](https://github.com/FVsonar/github-chinese/releases)
[![License](https://img.shields.io/github/license/FVsonar/github-chinese)](LICENSE)
[![GreasyFork](https://img.shields.io/badge/GreasyFork-install-0f9d58)](https://greasyfork.org/zh-CN/scripts/596491)

把 GitHub 网页界面汉化成简体中文的用户脚本，适用于 **篡改猴 / Tampermonkey**、**Violentmonkey** 等脚本管理器。

v2 重写了引擎，重点解决四个老问题：**译得不准、覆盖不全、切换时闪英文、词库/脚本不会自动更新**。

> 详细安装与排障：[docs/INSTALL.md](docs/INSTALL.md)  
> 开发/发版/踩坑清单：[docs/MAINTAINER.md](docs/MAINTAINER.md)  
> GreasyFork 上架与源同步：[docs/GREASYFORK.md](docs/GREASYFORK.md)

## 特性

**即时翻译，不再等 React 空闲。** 在 `document-start` 监听整个文档，解析阶段完成替换；React 水合把文本写回英文时，观察器立即补翻。

**全站词库兜底。** 构建时把上游 289 个页面中译法一致的约 1.4 万条词条提取为全局词库；1,700 余条页面差异译法和 6,015 条正则规则按页面优先。新版 React 全局导航、仓库操作栏、议题/拉取请求、设置、搜索筛选、仓库详情弹窗都有覆盖。

**只翻译界面。** 仓库名、用户名、议题/PR 标题、README、评论、提交信息、代码、文件名保持原文。

**译法修正层。** `src/overrides.json` 修正上游错译与不一致，例如 `Unstar → 取消星标`、`Notifications → 通知`；`Actions` 作为品牌名保留。新版界面缺失文案也在这里补齐。

**词库自动更新。** 启动后空闲时从 `@latest/dist/dict.js` 检查更新，写入脚本管理器缓存并热应用；下次打开直接读缓存。

**脚本自动更新。** `@updateURL` 使用 jsDelivr 的 tag 版本 `@latest`；CI 每 6 小时同步上游词库、递增版本、重建并打 tag。

## 安装

| 方式 | 链接 | 说明 |
| --- | --- | --- |
| GreasyFork | <https://greasyfork.org/zh-CN/scripts/596491> | 推荐，自动更新 |
| jsDelivr 精简版 | <https://cdn.jsdelivr.net/gh/FVsonar/github-chinese@latest/main.user.js> | 国内网络通常可用 |
| GitHub Raw | <https://raw.githubusercontent.com/FVsonar/github-chinese/main/main.user.js> | 篡改猴会弹出安装页 |
| jsDelivr 完整版 | <https://cdn.jsdelivr.net/gh/FVsonar/github-chinese@latest/dist/github-chinese-full.user.js> | 词库全内联，适合网络受限 |
| 自包含完整版（GitHub） | [`dist/github-chinese-full.user.js`](https://github.com/FVsonar/github-chinese/blob/main/dist/github-chinese-full.user.js) | 词库全内联 |

精简版和完整版 **二选一**，`@name` + `@namespace` 相同，安装另一个会覆盖升级。

## 发行版

每个 `v2.*` tag 都有对应的 GitHub Release，附件包含：

- `main.user.js`：精简版；
- `github-chinese-full.user.js`：完整版。

<https://github.com/FVsonar/github-chinese/releases>

Release 由 `.github/workflows/releases.yml` 自动补建/更新：push main 或 tag 时会检查所有 v2 tag，缺哪个补哪个，并把最新 tag 标记为 Latest。

### 安装后确认版本

在 GitHub 页面按 F12，Console 执行：

```js
document.documentElement.dataset.ghcVersion
```

应返回当前版本（如 `"2.0.3"`）。返回空说明脚本没运行，检查 Tampermonkey 是否启用、Edge/Chrome 是否开启「允许用户脚本」。

> 从 1.x 升级需要手动重装一次：旧版更新地址是 `raw.githubusercontent.com`，国内网络下通常拉不到。详见 [docs/INSTALL.md](docs/INSTALL.md)。

## 自动更新

- **脚本**：Tampermonkey 按周期检查 jsDelivr `@latest`；GreasyFork 安装的用户从 GF 更新。
- **词库**：运行时每 6 小时检查一次，独立于脚本发版。
- **GF 源同步**：源地址填 `https://raw.githubusercontent.com/FVsonar/github-chinese/main/main.user.js`，同步方式选自动。GF 服务端每天抓取，`@version` 增加后自动更新。GF 更新不需要账号密码或 Cookie。

## 工作原理

```
locals.js（上游 maboloshi/github-chinese 数据）
      │  build.mjs：归一化 + 提取全局词库 + 合并 overrides + 正则/标题/忽略规则
      ▼
dist/dict.js ── @require（固定 commit SHA）──┐
      │                                      ▼
      └── 运行时 6 小时检查 @latest ──────► src/engine.js（内联核心词库兜底）
                                             │
                                             ▼
                                      GitHub 页面 DOM
```

查找优先级：页面差异译法 → 公共词库 → 全局词库 → 日期/相对时间格式化 → 页面正则 + 公共正则。命中后按文本节点写入，保留首尾空白。

## 目录

```
.
├── src/
│   ├── engine.js                    # v2 引擎（构建时注入核心词库）
│   └── overrides.json               # 译法修正 + 新版界面补充 + 全局正则/忽略规则
├── locals.js                        # 上游词条数据（CI 自动同步）
├── locals.meta.json                 # 上游词库版本
├── version.json                     # 本脚本版本（CI 自动递增 build）
├── build.mjs                        # 构建：dict.js / 精简版 / 完整版
├── dict-sha.txt                     # @require 指向的 commit（CI/发版脚本写入）
├── dist/
│   ├── dict.js                      # 归一化词库（@require + 运行时同步源）
│   └── github-chinese-full.user.js  # 完整版（词库内联）
├── docs/
│   ├── INSTALL.md                   # 安装、更新、排障
│   ├── MAINTAINER.md                # 开发、发版、踩坑清单
│   └── GREASYFORK.md                # GF 上架与源同步
├── tests/
│   ├── engine.test.mjs              # jsdom 回归
│   └── e2e.mjs                      # 真实浏览器冒烟（默认 Edge 有头）
├── scripts/
│   ├── sync-upstream.mjs            # 同步上游词库
│   └── pin-dict.mjs                 # 固定词库 commit 并重建
├── .github/
│   ├── ISSUE_TEMPLATE/              # Bug / 翻译补充表单
│   ├── PULL_REQUEST_TEMPLATE.md
│   ├── dependabot.yml
│   └── workflows/
│       ├── sync-upstream.yml        # 定时同步 + 自动 tag
│       ├── build.yml                # 构建校验 + 测试
│       ├── releases.yml             # 自动补建 v2 tag 的 Release
│       └── purge-cdn.yml            # tag 时清理 jsDelivr 缓存
├── CONTRIBUTING.md                  # 贡献指南
├── SECURITY.md                      # 安全报告
├── .gitattributes                   # 强制 LF，避免 CRLF 污染构建
├── .editorconfig
└── main.user.js                     # 精简版（内联核心词库 + @require 完整词库）
```

## 本地开发

需要 Node.js 20+。

```sh
npm install
npm run build     # 生成 main.user.js / dist/dict.js / dist/github-chinese-full.user.js
npm test          # jsdom 回归（无需网络）
npm run test:e2e  # 真实浏览器冒烟：默认 Edge 有头模式
npm run sync      # 手动同步上游词库
```

`npm run test:e2e` 优先使用本机 Edge，有头运行；可用 `EDGE_PATH` / `CHROME_PATH` 指定浏览器，`E2E_HEADLESS=1` 才无头。**不要用无头结果下最终结论**，GitHub 的 React 水合、登录态侧栏和扩展环境都可能在无头下不同。

## 发版

完整的两提交 + pin + tag 流程见 [docs/MAINTAINER.md](docs/MAINTAINER.md)。最短版本：

```sh
# 递增 version.json / package.json 后
node build.mjs
git add -A && git commit -m "feat: ..."

npm run pin
git add dict-sha.txt main.user.js dist/github-chinese-full.user.js
git commit -m "build: 固定词库 commit SHA"

git push origin main
git tag -a v2.0.3 -m "v2.0.3"
git push origin v2.0.3
```

`npm run pin` 必须在前一个提交已包含 `dist/dict.js` 后执行。tag 会触发 jsDelivr 缓存清理。

## 踩坑速查

完整 20 条见 [docs/MAINTAINER.md](docs/MAINTAINER.md#踩过的坑务必先看)，最容易复发的：

- **不要用 jsDelivr `@main` 做安装/更新地址**：分支解析缓存曾长期返回 1.0.0。用 `@latest` + tag + purge；`@main` 只作运行时最后回退。
- **GF `@require` 必须固定 40 位 commit SHA**；分支/tag/raw 会被拒。用 `dict-sha.txt` 和两提交流程。
- **CI 是浅克隆**：显式 pin 的 SHA 不要再做 `git show` 存在性校验，否则会回退 `@latest`/`@main`，产物与提交不一致。
- **函数型正则替换不能序列化**：上游 460 条函数规则构建时跳过，日期/相对时间由引擎内置格式化，长尾动态文案可能保持英文。
- **搜索限定符 `is:issue` / `state:open` 不能翻**；`li.mt-2` 不能整块忽略；不要翻译 `data-content`。
- **`document-start` 时 `documentElement` 可能为 null**：等根节点出现再初始化。
- **词库热更新不会重写已经显示为中文的旧译文**：措辞修正要刷新页面。
- **Edge 需开启「允许用户脚本」**；真实扩展测试用商店版 TM，不要拿解包临时配置的异常下结论。

## 已知边界

- 只翻译界面文案；用户内容保持原文。
- 上游部分函数型规则（表情回应、账单表格等）无法安全序列化，长尾动态文案可能保持英文。
- 极少数页面结构变化可能漏翻；脚本菜单可开启「收集未翻译词条」，导出后补进 `overrides.json`。

## 上游与致谢

引擎为本项目重写；**词条数据**来自 [maboloshi/github-chinese](https://github.com/maboloshi/github-chinese)（沙漠之子）与原作者楼教主（<http://www.52cik.com/>），遵循 **GPL-3.0**。再分发时请保留上游署名与许可。

## 许可证

[GPL-3.0](LICENSE)
