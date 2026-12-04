# 安装与更新说明

## 支持环境

- 浏览器：Microsoft Edge、Chrome、Firefox、Safari（需支持用户脚本管理器）。
- 脚本管理器：Tampermonkey（篡改猴）、Violentmonkey（暴力猴）等。
- Edge / Chrome 新版需要开启扩展的「允许用户脚本」权限，见下文。

## 安装（三选一）

| 方式 | 链接 | 适用 |
| --- | --- | --- |
| GreasyFork | <https://greasyfork.org/zh-CN/scripts/596491> | 推荐，自动更新 |
| jsDelivr 精简版 | <https://cdn.jsdelivr.net/gh/FVsonar/github-chinese@latest/main.user.js> | 国内网络通常可用 |
| jsDelivr 完整版 | <https://cdn.jsdelivr.net/gh/FVsonar/github-chinese@latest/dist/github-chinese-full.user.js> | 词库全内联，适合网络受限 |
| GitHub Releases | <https://github.com/FVsonar/github-chinese/releases> | 下载附件 `main.user.js` / `github-chinese-full.user.js` |

精简版和完整版 **二选一**，`@name` + `@namespace` 相同，安装另一个会覆盖升级。

每个 `v2.*` Release 都带两个附件；适合直接下载 .user.js 拖进浏览器安装。

### Edge 额外设置

1. 地址栏打开 `edge://extensions/?id=iikmkjmpaadaobahmlepeloendndfphd`。
2. 打开「允许用户脚本」。
3. 如果 Tampermonkey 面板提示「请启用允许用户脚本扩展设置」，回到上一步开启后重启浏览器。
4. 确认 Tampermonkey 已启用、脚本未被划掉或禁用。

Chrome 对应位置：`chrome://extensions/?id=<Tampermonkey ID>` →「允许用户脚本」。

## 从 1.x 升级

1.x 的更新地址是 `raw.githubusercontent.com`，国内网络通常拉不到，所以它**不会自动升级**。请手动处理一次：

1. 打开 Tampermonkey 管理面板，删除旧的「GitHub汉化脚本」。
2. 用上面的 jsDelivr `@latest` 链接或 GreasyFork 重新安装。
3. 刷新 GitHub 页面。

如果不删除直接安装，`@name` + `@namespace` 相同会覆盖升级；删除是为了避免旧缓存/旧版本残留。

## 确认真实运行的版本

在 GitHub 页面按 F12，Console 执行：

```js
document.documentElement.dataset.ghcVersion
```

- 返回 `"2.0.3"`（或当前最新版）：脚本已生效。
- 返回 `null` / `undefined`：脚本没运行，检查 Tampermonkey 是否启用、脚本是否被禁用、「允许用户脚本」是否开启。
- 返回 `"1.0.0"`：还是旧版，按上一节重装。

也可以看 Console 的启动日志：

```
[GHC] v2.0.3 已启动；词库 1.9.4.6-... 来源 require
```

## 自动更新

### 脚本更新

- Tampermonkey 会按自己的周期检查 `@updateURL`（jsDelivr `@latest`）。
- GreasyFork 安装的用户从 GreasyFork 更新。
- 更新后刷新 GitHub 页面。

### 词库更新

- 脚本启动后空闲时会从 `@latest/dist/dict.js` 检查词库，每 6 小时最多一次。
- 有新词库会写入 Tampermonkey 缓存，并立即重扫当前页；下次打开直接读缓存。
- 词库更新通常不需要等脚本发版。

### GreasyFork 源同步（维护者）

1. 打开 <https://greasyfork.org/zh-CN/scripts/596491/edit>。
2. 源地址填：
   `https://raw.githubusercontent.com/FVsonar/github-chinese/main/main.user.js`
3. 同步方式选「自动 / 定期检查并同步」，保存。
4. GF 服务端每天抓取；`@version` 增加后自动更新条目。

GF 没有公开的“更新脚本”API，不需要提供账号密码或 Cookie。手动更新时，直接把仓库当前的 `main.user.js` 粘贴进 GF 编辑页保存即可。

## 使用

安装后打开 GitHub 即自动生效。点击脚本管理器图标可以看到：

- 汉化开关；
- 词库版本 / 检查更新；
- 重新翻译当前页；
- 收集未翻译词条 / 导出；
- 清除词库缓存。

## 常见问题

**页面还是英文**

1. 先查 `document.documentElement.dataset.ghcVersion`。
2. 不是当前版本 → 重装 `@latest` 或从 GF 更新。
3. 是当前版本 → 检查 Tampermonkey 脚本是否被禁用、Edge「允许用户脚本」是否开启。
4. 只有个别位置英文 → 脚本菜单开启「收集未翻译词条」，导出后反馈。

**登录后右侧 Releases / Packages / Contributors / Languages 还是英文**

2.0.1 已修复 `li.mt-2` 整块忽略的问题。确认版本 ≥ 2.0.1；仍是旧版请重装。

**搜索框里的 `is:issue` / `state:open` 被翻译**

2.0.2 已加入查询限定符保护。确认版本 ≥ 2.0.2。

**词库改了但页面没变**

引擎不会重写已经显示为中文的旧译文；刷新页面即可。新出现的英文节点会即时翻译。

**自动更新没生效**

- 1.x 的更新地址已失效，必须手动升级一次。
- 检查 Tampermonkey 的更新周期/是否允许自动更新。
- 维护者检查 `@latest` 是否为最新 tag，必要时调用 jsDelivr purge。

**只翻译界面，不翻译用户内容**

仓库名、用户名、议题/PR 标题、README、评论、提交信息、代码、文件名保持原文，这是设计行为。

## 卸载

在 Tampermonkey 管理面板删除「GitHub汉化脚本」即可。脚本不写入 GitHub 账号数据，删除后刷新页面恢复英文。
