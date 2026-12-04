# 贡献指南

感谢参与。这个项目只做一件事：把 GitHub 的**界面文案**翻译成简体中文，同时不碰用户内容。

## 最有用的贡献

### 1. 补充/修正翻译

不要直接改 `dist/dict.js` 或 `main.user.js`（构建产物）。改 [src/overrides.json](src/overrides.json)：

- `force`：最高优先级，用于品牌名、已确认错译。
- `global`：全站文案。
- `pages`：只对某个页面类型生效（`repository`、`repository/issues`、`search` 等）。
- `regexp`：动态数量/日期等模式，格式 `["pattern", "flags", "replacement"]`。
- `ignoreExtra`：全局忽略选择器。

改完执行：

```sh
node build.mjs
npm test
```

如果只是补文案，最好附上页面 URL、英文原文、建议译文和截图，方便复核。

### 2. 报告漏翻

使用「翻译补充」Issue 模板。注意：仓库名、用户名、README、评论、提交信息、代码、文件名、议题标题属于用户内容，不会翻译。

### 3. 引擎/构建/测试

先读 [docs/MAINTAINER.md](docs/MAINTAINER.md)，尤其是「踩过的坑」20 条。常用命令：

```sh
npm install
npm test
npm run test:e2e   # 默认 Edge 有头
npm run build
```

真实浏览器验证以 Edge 有头为准；不要只用无头结果下结论。

## 提交前检查

- [ ] `npm test` 通过。
- [ ] `npm run test:e2e` 通过（或说明网络原因跳过）。
- [ ] 改了词条/引擎时，递增 `version.json` 的 build。
- [ ] 在 `CHANGELOG.md` 添加对应 `## x.y.z` 段落（Release 说明由它生成）。
- [ ] 涉及 `@require` 时，执行 `npm run pin`，提交 `dict-sha.txt` 和产物。
- [ ] 没有把用户内容纳入翻译。
- [ ] 新增文案附截图/页面 URL。

## 提交信息

建议使用：

```text
feat: ...
fix: ...
docs: ...
build: ...
test: ...
ci: ...
```

不要提交 `node_modules/`、`.tmp/`、浏览器配置或任何 Token/Cookie。

## 许可

贡献的代码与词条默认按 **GPL-3.0** 发布。词条数据来自 [maboloshi/github-chinese](https://github.com/maboloshi/github-chinese)，请保留上游署名。
