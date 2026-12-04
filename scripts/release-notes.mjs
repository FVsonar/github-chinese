#!/usr/bin/env node
/**
 * 从 CHANGELOG.md 生成人类可读的 GitHub Release 说明。
 *
 *   node scripts/release-notes.mjs v2.0.3 > /tmp/release-notes.md
 *
 * 找不到对应版本段落时输出空内容（调用方回退到 gh --generate-notes）。
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const tag = process.argv[2];
if (!tag || !/^v\d+\.\d+\.\d+$/.test(tag)) {
  console.error('usage: node scripts/release-notes.mjs v2.0.3');
  process.exit(2);
}
const version = tag.slice(1);
const changelog = fs.readFileSync('CHANGELOG.md', 'utf8');

const start = changelog.indexOf('## ' + version);
if (start < 0) process.exit(0);
const next = changelog.indexOf('\n## ', start + 1);
const raw = (next < 0 ? changelog.slice(start) : changelog.slice(start, next)).trim();
const lines = raw.split('\n');
const body = lines.slice(1).join('\n').trim();
if (!body) process.exit(0);
const bodyFixed = body.replace(/\]\(docs\//g, '](https://github.com/FVsonar/github-chinese/blob/main/docs/');

let tags = [];
try {
  tags = execFileSync('git', ['tag', '-l', 'v*', '--sort=v:refname'], { encoding: 'utf8' })
    .split('\n').map((s) => s.trim()).filter(Boolean);
} catch { /* ignore */ }
const index = tags.indexOf(tag);
const previous = index > 0 ? tags[index - 1] : null;
const repo = 'https://github.com/FVsonar/github-chinese';
const compare = previous ? `\n### 完整变更\n\n${repo}/compare/${previous}...${tag}\n` : '';

process.stdout.write(`## GitHub 汉化脚本 ${version}

**安装/更新**：[docs/INSTALL.md](${repo}/blob/main/docs/INSTALL.md) · **GreasyFork**：https://greasyfork.org/zh-CN/scripts/596491

### 更新内容

${bodyFixed}

### 附件

- \`main.user.js\`：精简版（内联核心词库 + \`@require\` 完整词库），推荐日常使用。
- \`github-chinese-full.user.js\`：完整版（词库全部内联），适合网络受限环境。

### 验证

- \`npm test\`：7 项 jsdom 回归
- \`npm run test:e2e\`：Edge 有头模式，仓库页 / 议题页
${compare}`);
