# GreasyFork 上架与同步

## 上架信息

- 脚本名称：`GitHub汉化脚本`
- 英文名：`GitHub Chinese Localization`
- 命名空间：`https://github.com/FVsonar/github-chinese`
- 版本：以 `main.user.js` 的 `@version` 为准（当前 2.0.3）
- 许可证：GPL-3.0
- 源码/主页：<https://github.com/FVsonar/github-chinese>
- 只上传 **精简版** `main.user.js`（约 660 KB），不要上传 1.76 MB 的完整版。

## 简介（短）

把 GitHub 网页界面汉化成简体中文：即时翻译、全站词库兜底、词库自动同步。只翻译界面，不碰代码、README、评论、提交信息等用户内容。

## 详细描述

```markdown
把 GitHub 网页界面汉化成简体中文。

## 特点

- 即时翻译：document-start 监听 DOM，解析阶段完成替换，不等 React 空闲。
- 全站词库兜底：上游 289 个页面中译法一致的词条提取为全局词库，任意页面可命中。
- 覆盖新版 React 全局导航、仓库操作栏、议题/拉取请求、设置、搜索筛选、仓库详情弹窗等。
- 只翻译界面：代码、README、评论、提交信息、文件名、用户名、议题标题保持原文。
- 词库自动更新：每 6 小时检查一次，热应用到当前页并缓存。
- 脚本更新地址使用 jsDelivr `@latest`，发版后自动更新。

## 安装

安装 Tampermonkey / Violentmonkey 后点击安装即可。
Edge/Chrome 需要在扩展详情里开启「允许用户脚本」。

## 更新

- 脚本：Tampermonkey 按周期检查更新。
- 词库：独立于脚本更新，无需重新安装。

## 已知限制

- 上游部分动态文案（日期、表情、账单等函数型规则）由引擎内置格式化接管，极少数长尾动态文案可能保持英文。
- 用户内容不翻译。
- 遇到漏翻可在脚本菜单开启「收集未翻译词条」并反馈。

源码：https://github.com/FVsonar/github-chinese
许可证：GPL-3.0
```

## 源地址与自动同步

GreasyFork 支持从源地址自动同步，这是唯一可靠的自动更新方式：

1. 打开 <https://greasyfork.org/zh-CN/scripts/596491/edit>。
2. 源地址填：
   ```
   https://raw.githubusercontent.com/FVsonar/github-chinese/main/main.user.js
   ```
3. 同步方式选「自动 / 定期检查并同步」，保存。
4. GF 服务端每天抓取；`@version` 增加后自动更新 GF 条目。
5. 用户在 Tampermonkey 里从 GF 更新。

## 手动更新

GF 没有公开的“更新脚本”API（只有需要登录会话的预填表单）。没有配置源同步时：

1. 打开编辑页。
2. 把仓库当前的 `main.user.js` 全文粘贴到代码框（必须是 `npm run pin` 之后、`@require` 带 40 位 SHA 的版本）。
3. 保存。GF 会生成新版本。
4. 确认 GF 页面版本与 `@version` 一致。

## 注意事项

- `@require` 必须是 `https://cdn.jsdelivr.net/gh/FVsonar/github-chinese@<40位commit SHA>/dist/dict.js`。分支/tag/raw 会被 GF 拒收。
- 发布前确认 pinned URL 返回 200：
  ```sh
  curl -I https://cdn.jsdelivr.net/gh/FVsonar/github-chinese@<SHA>/dist/dict.js
  ```
- 不要向任何人提供 GF 密码或 Cookie。源同步不需要凭据。
- 版本号不增加，GF 和 Tampermonkey 都不会认为有新版本。
- jsDelivr `@main` 分支缓存不可靠，安装/更新请用 `@latest`；发 tag 后 `purge-cdn.yml` 会清理缓存。
