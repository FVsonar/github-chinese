# 开发与维护指南

面向后续接手的人或 AI。先读这一页，再动代码。所有命令都在仓库根目录执行。

## 30 秒了解项目

这是一个把 GitHub 网页界面汉化的用户脚本：

- 引擎在本仓库：`src/engine.js`，不跟随上游引擎升级。
- 词条数据来自 [maboloshi/github-chinese](https://github.com/maboloshi/github-chinese) 的 `locals.js`，CI 每 6 小时同步。
- `build.mjs` 把上游页面级词库压缩成：
  - `dist/dict.js`：归一化词库（`@require` + 运行时同步源）。
  - `main.user.js`：精简版（内联核心词库，`@require` 完整词库）。
  - `dist/github-chinese-full.user.js`：完整版（词库全内联，适合网络受限）。
- 用户脚本的安装/更新走 jsDelivr 的 **tag 版本 `@latest`**；`@require` 必须固定到 40 位 commit SHA（GreasyFork 白名单要求）。
- 运行时会从 `@latest/dist/dict.js` 检查词库更新，缓存到脚本管理器，热应用到当前页。

## 目录地图

```
src/engine.js                  # 引擎：即时翻译、观察器、属性/Shadow DOM、运行时同步、菜单
src/overrides.json             # 本项目修正层：force/global/pages/regexp/ignoreExtra
locals.js                      # 上游词条数据（不要手改；CI 同步）
locals.meta.json               # 上游词库版本
version.json                   # 本脚本版本：major/minor/build
build.mjs                      # 归一化 + 全局词库提取 + 产物生成
dict-sha.txt                   # @require 指向的 commit（CI/发版脚本写入）
main.user.js                   # 构建产物（精简版）
dist/dict.js                   # 构建产物（词库）
dist/github-chinese-full.user.js
tests/engine.test.mjs          # jsdom 单元/回归测试
tests/e2e.mjs                  # 真实浏览器冒烟测试（默认 Edge 有头）
scripts/sync-upstream.mjs      # 同步上游词库
scripts/pin-dict.mjs           # 把 HEAD 固定成词库 commit 并重建
.github/workflows/build.yml    # push 时构建 + 测试 + 产物一致性校验
.github/workflows/sync-upstream.yml  # 定时同步 + 自动 tag
.github/workflows/releases.yml       # 为每个 v2 tag 补建 Release（附件：精简版/完整版）
.github/workflows/purge-cdn.yml      # tag 时清理 jsDelivr 缓存
.github/ISSUE_TEMPLATE/        # Bug / 翻译补充表单
CONTRIBUTING.md / SECURITY.md  # 贡献与安全说明
```

## 本地开发

需要 Node.js 20+。

```sh
npm install
npm run build     # 生成三个产物
npm test          # jsdom 回归，不依赖网络
npm run test:e2e  # 真实浏览器冒烟，默认使用本机 Edge 有头模式
```

`npm run test:e2e` 会优先找 Edge：

```
C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe
C:\Program Files\Microsoft\Edge\Application\msedge.exe
```

也可用 `EDGE_PATH` / `CHROME_PATH` 指定浏览器。**默认有头**；只有明确设置 `E2E_HEADLESS=1` 才无头。不要用无头结果下最终结论——GitHub 的 React 水合、登录态侧栏和扩展环境都可能在无头下不同。

### E2E 的边界

`tests/e2e.mjs` 是通过 Playwright 把脚本注入页面，验证的是**页面级行为**（翻译、SPA、查询语法、版本标记）。它不安装 Tampermonkey 扩展，因此不能替代一次真实 TM 手工冒烟。

真实扩展测试建议：

1. 用你日常的 Edge 配置（已安装商店版 Tampermonkey）手动安装/更新脚本。
2. `edge://extensions/?id=iikmkjmpaadaobahmlepeloendndfphd` 确认「允许用户脚本」开启。
3. Tampermonkey 面板确认脚本没有被划掉/禁用。
4. 打开 GitHub，Console 执行：
   ```js
   document.documentElement.dataset.ghcVersion
   ```
   应返回当前版本号。
5. 截图留存。登录态才能看到 Pin / Watch / 仓库详情弹窗。

**不要在全新临时配置里用 `--load-extension` 加载解包的 TM 就断定脚本失效**：Edge 158 会把 URL 安装的脚本标成「来源未知」并默认禁用，TM 的解包环境还可能出现 `content.js` 的 `runtime.connect` 报错；这是测试环境问题，不是脚本逻辑问题。用商店安装的 TM 验证。

## 构建与发布

### 版本号

- `version.json`：`major.minor.build`，生成 `@version`（如 `2.0.3`）。
- **任何影响脚本或词库的改动都要递增 build。** 词库代次 `DICT_GEN = 上游版本 + 脚本版本`，不递增的话运行时同步不会把新词库识别为新版本。
- 只改 README/注释可以递增 build 做一次文档发布，也可以不发布；但 GF 同步依赖 `@version` 变化。

### 手动发布（代码改动）

```sh
# 1) 本地验证
npm test
npm run test:e2e

# 2) 递增 version.json 的 build，并同步 package.json / package-lock.json
npm install --package-lock-only

# 3) 生成词库数据
node build.mjs

# 4) 先提交数据（让 @require 的 SHA 有落脚点）
git add locals.js locals.meta.json version.json src/ dist/dict.js tests/ scripts/
git commit -m "feat: ..."

# 5) 固定词库 commit 并重建脚本（HEAD 必须已包含 dist/dict.js）
npm run pin

# 6) 提交 pin 后的产物
git add dict-sha.txt main.user.js dist/github-chinese-full.user.js
git commit -m "build: 固定词库 commit SHA"

# 7) 一次性 push 两个提交，再打 tag（tag 会触发 CDN purge）
git push origin main
git tag -a v2.0.3 -m "v2.0.3"
git push origin v2.0.3
```

`releases.yml` 会在 push main / tag 后检查所有 `v2.*` tag，缺 Release 的自动创建，附件为 `main.user.js` + `github-chinese-full.user.js`；最新 tag 标记为 Latest。发布后检查 <https://github.com/FVsonar/github-chinese/releases>。

Release 说明由 `scripts/release-notes.mjs` 从 `CHANGELOG.md` 对应版本段落生成，包含安装/更新链接、更新内容、附件说明、验证与完整 compare 链接；已存在的 Release 在每次 push 时也会同步更新说明。**发版前必须在 CHANGELOG 添加 `## x.y.z` 段落**，否则会回退到 GitHub 自动生成的“Full Changelog”占位内容。

顺序很重要：`npm run pin` 会读取 `git rev-parse HEAD`，如果 HEAD 还没有 `dist/dict.js`，它会拒绝执行或回退。

### CI 自动发布词库

`.github/workflows/sync-upstream.yml`：

1. 每 6 小时抓上游 `locals.js`。
2. 有变化：更新 `locals.js` / `locals.meta.json`，递增 `version.json` build。
3. 第一次构建并提交数据 + `dist/dict.js`（commit A）。
4. 把 A 的 SHA 写入 `dict-sha.txt`，重建并提交 `main.user.js` / 完整版（commit B）。
5. 一次性 push A+B，再打 `v<version>` tag。
6. tag 触发 `purge-cdn.yml`，清理 jsDelivr 的 `@latest` / `@main` 缓存。

注意：`build.yml` 使用浅克隆。`git show <dictSha>:dist/dict.js` 在浅克隆里会失败，所以构建逻辑对**显式写入的 `dict-sha.txt`** 直接信任；只有回退到 HEAD 时才做存在性校验。不要“修”成浅克隆下取不到就回退 `@main`，否则又会出现 1.0.0 复活。

## CDN / 更新链路

- 安装与 `@updateURL` / `@downloadURL`：`https://cdn.jsdelivr.net/gh/FVsonar/github-chinese@latest/...`
- `@require`：`https://cdn.jsdelivr.net/gh/FVsonar/github-chinese@<40位SHA>/dist/dict.js`
- 运行时词库同步：优先 `@latest`，再 fastly/gcore/testingcf，再 raw，最后 `@main`。
- **不要用 `@main` 做安装/更新地址。** 我们实测 jsDelivr 的 `@main` 分支解析缓存长期返回 1.0.0，导致用户装了旧版还无法更新。`@latest` 按 tag 解析，打 tag 后配合 purge 才可靠。
- jsDelivr 缓存清理是公开接口，无需鉴权：
  ```sh
  curl https://purge.jsdelivr.net/gh/FVsonar/github-chinese/@latest/main.user.js
  ```
  `purge-cdn.yml` 已自动化。
- 发布后必须验证：
  ```sh
  curl -I https://cdn.jsdelivr.net/gh/FVsonar/github-chinese/@latest/main.user.js
  ```
  以及 `@require` 的 pinned URL 返回 200。

## GreasyFork

- GF 只收**精简版**（`main.user.js`，约 660 KB），不要把 1.76 MB 的完整版贴上去。
- GF 对 `@require` 的白名单要求：jsDelivr 的 GitHub 源必须是 `gh/user/repo@<40位commit SHA>/path`，不能是分支/tag。`dict-sha.txt` + CI 两提交流程就是为这个存在的。
- GF **没有更新脚本的 API**。可用的自动化只有网页里的「源地址 + 自动同步」；预填更新 URL 需要登录会话 cookie，不适合 CI，也不要把 cookie 交出去。
- 推荐配置：
  - 源地址：`https://raw.githubusercontent.com/FVsonar/github-chinese/main/main.user.js`
  - 同步方式：自动
- 没有配置源同步时，每次发版手动粘贴 `main.user.js`。

## 词条维护

改 `src/overrides.json`，不要改 `dist/dict.js`。

优先级（引擎实际查找顺序）：

1. `force`：最高，覆盖所有页面差异（品牌名、已确认错译）。
2. 页面差异 `pages[page]`：只对指定页面生效。
3. 公共词库 `public.static`。
4. 全局词库 `universal`（构建时从各页译法一致的词条提取）。
5. 日期/相对时间格式化。
6. 页面正则 + 公共正则（`regexp`）。
7. `ignoreExtra`：全局忽略选择器；`HARD_IGNORE` 在 `engine.js` 里。

常用字段：

```json
{
  "force": { "Unstar": "取消星标" },
  "global": { "Businesses": "企业" },
  "pages": { "repository": { "Star": "星标" } },
  "regexp": [["^(\\d+) characters? remaining$", "", "还可输入 $1 个字符"]],
  "ignoreExtra": [".some-user-content"]
}
```

注意：override 的键会做弯引号/空白归一化；写 `’` 或 `'` 都可以匹配。

## 踩过的坑（务必先看）

1. **jsDelivr `@main` 缓存陈旧**：实测返回过 1.0.0。安装/更新/同步一律 `@latest` + tag + purge；`@main` 只做最后回退。
2. **GF `@require` 必须 40 位 SHA**：分支/tag/raw 都会被拒。用 `dict-sha.txt`。
3. **浅克隆里 `git show` 会失败**：CI 是浅克隆；显式 pin 的 SHA 不要再做存在性校验，否则构建会回退 `@main`，产物与提交不一致。
4. **函数型正则替换不能序列化**：上游有 460 条用函数做日期/表情/账单替换的规则；`String(fn)` 会把函数源码当译文插进页面。构建时跳过，日期/相对时间由引擎内置格式化，长尾动态文案可能保持英文。
5. **弯引号不归一化会漏翻**：`what’s` 与 `what's` 必须同键；词库和 overrides 都要归一化。
6. **搜索限定符不能翻**：`is:issue`、`state:open` 被翻成「是:议题 / state:打开」会破坏查询语义。保留 QueryBuilder 忽略规则，并保留 `SKIP_RE` 里的 qualifier 兜底。
7. **`li.mt-2` 不能整类忽略**：登录态仓库侧栏的 Releases / Packages / Contributors / Languages 会整块被跳过。2.0.1 已从忽略规则里移除。
8. **不要翻译 `data-content`**：React 用它恢复原文，翻译可能破坏组件行为。
9. **document-start 时 `documentElement` 可能为 null**：引擎用 MutationObserver 等根节点出现；不要把 `initLangEnv` 之类的代码直接写死 `document.documentElement.lang`。
10. **热更新不会重写已经显示为中文的旧译文**：引擎会跳过含 CJK 的文本；措辞修正要刷新页面。新出现的英文节点会即时翻译。
11. **脚本身份靠 `@name` + `@namespace`**：`@name` 必须保持 `GitHub汉化脚本`（没有空格），否则 TM 会当成新脚本，无法原地升级。
12. **版本号不涨就不会更新**：TM/GF 都看 `@version`；只改 overrides/引擎也要递增 build。
13. **Edge 无头/解包 TM 不能代表真实环境**：用 Edge 有头 + 商店 TM；全新临时配置里 TM 可能把 URL 安装的脚本标为来源未知并禁用。
14. **Edge 需要「允许用户脚本」**：`edge://extensions/?id=iikmkjmpaadaobahmlepeloendndfphd` 里开启；否则 TM 面板会提示，脚本不执行。
15. **CRLF 会污染构建**：Windows 上 `core.autocrlf=true` 时，干净 checkout 的 `engine.js` 可能是 CRLF，重建产物与提交的 LF 不一致。CI 是 LF；本地复现 CI 时用 `git config core.autocrlf false` 重建。
16. **用户内容必须保持原文**：README、评论、提交信息、代码、文件名、议题标题、用户名。忽略规则改动后要回归 `tests/engine.test.mjs`。
17. **GF 没有更新 API**：不要找 token/密码方案；源同步或手动上传。
18. **完整版不要上 GF**：1.76 MB 体积大、审核风险高；GF 只传精简版。
19. **`@require` URL 必须真的存在**：发布后 `curl -I` 检查 pinned URL；commit A 必须包含 `dist/dict.js`。
20. **不要杀掉用户正在使用的 Edge** 来做真实配置测试；用新配置或副本，并明确说明限制。

## 调试清单

- 页面 Console：`[GHC] v2.0.3 已启动；词库 ... 来源 ...`
- 页面根节点：`document.documentElement.dataset.ghcVersion`
- 加 `?ghc_debug=1` 后可用 `window.__GHC__.state`、`.translate()`、`.lookup()`。
- TM 面板：脚本是否安装、版本、是否被划掉/禁用。
- `edge://extensions/?id=iik...`：允许用户脚本、站点访问。
- `dist/dict.js`：`m.g` 是否为新代次。
- jsDelivr：`@latest` 内容、pinned URL 200、purge 结果。
- 运行时词库：TM 菜单「词库版本/检查更新」、Console 的「词库已更新」。
- 未翻译词条：菜单开启收集 → 导出，补进 `overrides.json`。

## 回滚

- 代码/词库回滚：`git revert` 对应提交，递增 build，重建 pin，打新 tag；不要移动已发布的 tag（除非事故且无用户安装）。
- CDN 仍返回旧版：调用 purge；确认 tag 存在；`@latest` 解析的是最新 tag。
- GF 回滚：GF 编辑页粘贴上一个版本的 `main.user.js`，保存后会生成新版本。
- 用户端：TM 面板可重装指定版本；脚本不写入页面持久数据，删除即回滚。
