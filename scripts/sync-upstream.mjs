#!/usr/bin/env node
/**
 * 同步上游 maboloshi/github-chinese 的词库。
 *
 * 只同步数据（locals.js），不同步上游引擎；本项目引擎独立维护。
 * 变化时自动递增 version.json 的 build 号，供用户脚本更新检查使用。
 *
 * 用法：node scripts/sync-upstream.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UPSTREAM = 'https://raw.githubusercontent.com/maboloshi/github-chinese/gh-pages';
const FILES = {
  locals: UPSTREAM + '/locals.js',
  script: UPSTREAM + '/main.user.js'
};

const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8').replace(/^\uFEFF/, '');
const write = (name, text) => fs.writeFileSync(path.join(ROOT, name), text, 'utf8');
const json = (name) => JSON.parse(read(name));

async function fetchText(url, attempts = 3) {
  let lastError;
  for (let i = 0; i < attempts; i++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30000);
      const res = await fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now(), {
        signal: controller.signal,
        headers: { 'User-Agent': 'github-chinese-sync' }
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.text();
    } catch (error) {
      lastError = error;
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
  throw lastError;
}

function validateLocals(code) {
  const sandbox = { console };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'locals.js' });
  if (!sandbox.I18N || !sandbox.I18N['zh-CN'] || !sandbox.I18N.conf) {
    throw new Error('上游词库结构异常：缺少 I18N["zh-CN"] 或 I18N.conf');
  }
  const lang = sandbox.I18N['zh-CN'];
  const pages = Object.keys(lang).filter((k) => k !== 'public' && k !== 'title').length;
  if (pages < 50) throw new Error('上游词库页面数异常：' + pages);
  return pages;
}

const upstreamScript = await fetchText(FILES.script);
const versionMatch = upstreamScript.match(/^\/\/ @version\s+(\S+)/m);
const version = versionMatch ? versionMatch[1] : '';
if (!version) throw new Error('无法从上游 main.user.js 解析 @version');

const upstreamLocals = (await fetchText(FILES.locals)).replace(/^\uFEFF/, '');
const pages = validateLocals(upstreamLocals);

const currentLocals = read('locals.js');
const meta = json('locals.meta.json');
const versionFile = json('version.json');

const localsChanged = upstreamLocals !== currentLocals;
const versionChanged = meta.version !== version;

if (!localsChanged && !versionChanged) {
  console.log('上游词库无变化：' + version);
  process.exit(0);
}

write('locals.js', upstreamLocals);
write('locals.meta.json', JSON.stringify({
  version,
  source: 'https://github.com/maboloshi/github-chinese',
  syncedAt: new Date().toISOString().slice(0, 10)
}, null, 2) + '\n');

versionFile.build = Number(versionFile.build || 0) + 1;
write('version.json', JSON.stringify(versionFile, null, 2) + '\n');

console.log(`✓ 已同步上游词库 ${version}（${pages} 个页面，${localsChanged ? '内容有变化' : '仅版本变化'}）`);
console.log(`✓ 版本号提升为 ${versionFile.major}.${versionFile.minor}.${versionFile.build}`);
