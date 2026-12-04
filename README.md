# GitHub 汉化脚本 v2

把 GitHub 网页界面汉化成简体中文的用户脚本，适用于 **篡改猴 / Tampermonkey**、**Violentmonkey** 等脚本管理器。

v2 重新设计了引擎，重点解决四个老问题：**译得不准、覆盖不全、切换时闪英文、词库/脚本不会自动更新**。

## 现在解决了什么

**即时翻译，不再等 React 空闲。** 脚本在 `document-start` 就监听整个文档，解析中的节点在首次绘制前替换；不再使用 800/1600/3000ms 的定时补翻，也不再把顶栏翻译推迟到「渲染空闲 700ms 之后」。React 水合把文本写回英文时，观察器会立刻补翻。

**全站词库兜底，覆盖率显著提升。** 构建时把上游 289 个页面词库中「各页译法一致」的约 1.4 万条词条提取成全局词库，任何页面都能命中；各页面特有的差异译法（1,700 余条）和 6,006 条正则规则按页面优先。新版 React 全局导航（Products / Developers / Businesses / Resources / Pricing…）、仓库操作栏、设置页、搜索筛选等都有覆盖。

**译法修正层。** 上游词库中已知的错译/不一致由 `src/overrides.json` 覆盖，例如 `Unstar → 取消星标`、`Notifications → 通知`；`Actions` 作为品牌名保持原文。新版界面缺失的 160 余条文案也在这里补齐。

**词库自动同步。** 脚本启动后空闲时从 jsDelivr 拉取 `dist/dict.js`，与本地版本比较，更新后写入脚本管理器缓存并立即重扫当前页；下次打开页面直接从缓存读取，无网络等待。仓库内的 GitHub Actions 每 6 小时同步上游 [maboloshi/github-chinese](https://github.com/maboloshi/github-chinese) 的词库并自动递增版本。

**更新链路。** 脚本的 `@updateURL` 指向 jsDelivr 的 `@latest`，脚本管理器按自身周期检查更新；词库则独立于脚本更新，不必等脚本发版。CI 提交 `dist/dict.js` 后会把 `@require` 固定到该 commit 的 SHA，满足 GreasyFork 的 CDN 白名单要求。

## 安装

| 方式 | 链接 | 说明 |
| --- | --- | --- |
| GreasyFork | <https://greasyfork.org/zh-CN/scripts/596491> | 推荐；上架版本更新到 2.0.0 后可用 |
| jsDelivr 精简版（国内） | <https://cdn.jsdelivr.net/gh/FVsonar/github-chinese@latest/main.user.js> | 国内网络通常可用，篡改猴会弹出安装页 |
| GitHub Raw | <https://raw.githubusercontent.com/FVsonar/github-chinese/main/main.user.js> | 篡改猴会弹出安装页 |
| jsDelivr 完整版 | <https://cdn.jsdelivr.net/gh/FVsonar/github-chinese@latest/dist/github-chinese-full.user.js> | 词库全部内联，不依赖安装时下载 |
| 自包含完整版（GitHub） | [`dist/github-chinese-full.user.js`](https://github.com/FVsonar/github-chinese/blob/main/dist/github-chinese-full.user.js) | 词库全部内联，适合网络受限环境 |

精简版和完整版 **二选一**：`@name` + `@namespace` 相同，安装另一个会直接覆盖升级。

> 从 1.x 升到 2.0.0 需要手动更新一次：旧版的更新地址是 `raw.githubusercontent.com`，在国内网络下通常拉不到。

## 工作原理

```
locals.js (上游数据)
      │  build.mjs：归一化 + 提取全局词库 + 合并 overrides + 正则/标题/忽略规则
      ▼
dist/dict.js ── @require（固定 commit SHA）──┐
      │                                      ▼
      └── 运行时 6 小时检查 @latest ──────► src/engine.js（内联核心词库兜底）
                                             │
                                             ▼
                                      GitHub 页面 DOM
```

引擎的优先级：页面差异译法 → 公共词库 → 全局词库 → 日期/相对时间格式化 → 页面正则 + 公共正则。命中后按文本节点写入，保留首尾空白；不碰 `code/pre/kbd/.markdown-body/评论/提交信息/文件列表` 等用户内容。

## 目录

```
.
├── src/
│   ├── engine.js                    # v2 引擎（构建时注入核心词库）
│   └── overrides.json               # 译法修正 + 新版界面补充 + 全局正则/忽略规则
├── locals.js                        # 上游词库数据（CI 自动同步）
├── locals.meta.json                 # 上游词库版本
├── version.json                     # 本脚本版本（CI 自动递增 build）
├── build.mjs                        # 构建：dist/dict.js / main.user.js / 完整版
├── dist/
│   ├── dict.js                      # 归一化词库（@require + 运行时同步源）
│   └── github-chinese-full.user.js  # 完整版（词库内联）
├── tests/engine.test.mjs            # jsdom 回归测试
├── scripts/sync-upstream.mjs        # 同步上游词库
├── .github/workflows/
│   ├── sync-upstream.yml            # 定时同步 + 自动发版提交
│   └── build.yml                    # 构建校验 + 测试
└── main.user.js                     # 精简版（内联核心词库 + @require 完整词库）
```

## 本地开发

需要 Node.js 20+。

```sh
npm install
npm run build     # 生成 main.user.js / dist/dict.js / dist/github-chinese-full.user.js
npm test          # jsdom 回归测试（无需网络）
npm run sync      # 手动同步上游词库
```

可选的真实页面检查（需要能访问 github.com，且本机有 Playwright Chromium）：

```sh
npm run test:e2e
```

### 关于 `dict-sha.txt`

`@require` 必须指向一个包含 `dist/dict.js` 的 commit（GreasyFork 只收这种形式）。CI 先提交词库数据，再把该 commit 的 SHA 写入 `dict-sha.txt`，然后重建脚本并提交；日常构建会读取它，保证产物可复现。

本地没有 `dict-sha.txt` 时，构建会回退到 `@latest`（仅脚本管理器可用，GreasyFork 会拒收）。正式发布走 CI，或手动：

```sh
# 提交 dist/dict.js 之后
npm run pin        # 写入 dict-sha.txt 并重建
```

## 维护与发布

- **上游词库**：`.github/workflows/sync-upstream.yml` 每 6 小时抓取 `maboloshi/github-chinese` 的 `locals.js`，有变化就递增版本、重建、提交。两次提交一次性 push，避免中间态触发构建校验。
- **构建校验**：`build.yml` 在 push 时重新构建并执行测试；产物与源码不一致会直接失败。
- **GreasyFork**：首次上架时粘贴 `main.user.js` 内容，源地址填本仓库即可开启从 GitHub 同步。之后 CI 的版本递增会通过 GreasyFork 的源同步和脚本管理器的 `@updateURL` 两条路径到达用户。
- **词库更新不需要发脚本**：运行时同步会在 6 小时内把新词库拉到用户本地缓存。
- **改了 `overrides.json` 或引擎后**，请递增 `version.json` 的 `build`（CI 同步上游时会自动递增）；词库代次包含脚本版本，否则运行时同步不会识别为新词库。

## 已知边界

- 只翻译界面文案。仓库名、用户名、议题/PR 标题、README、评论、提交信息、代码、文件名保持原文。
- 上游有 460 条用函数做动态替换的规则（日期、相对时间、表情回应、账单表格等），函数无法安全序列化，构建时跳过；日期和相对时间由引擎内置格式化接管，其余长尾动态文案可能保持英文。
- 极少数第三方/实验性页面结构变化可能导致个别文案漏翻；脚本菜单里可开启「收集未翻译词条」，导出后补充到 `overrides.json`。

## 上游与致谢

引擎为本项目重写；**词条数据**来自 [maboloshi/github-chinese](https://github.com/maboloshi/github-chinese)（沙漠之子）与原作者楼教主（<http://www.52cik.com/>），遵循 **GPL-3.0**。请再分发时保留上游署名与许可。

## 许可证

[GPL-3.0](LICENSE)
