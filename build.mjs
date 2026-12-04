#!/usr/bin/env node
/**
 * build.mjs —— 生成 v2 产物
 *
 *   dist/dict.js                          归一化词库（@require 用，也是运行时同步源）
 *   main.user.js                          精简版：内联核心词库 + @require 完整词库
 *   dist/github-chinese-full.user.js      完整版：词库全部内联，断网可用
 *
 * 词库处理：
 *   - 读取上游 locals.js（页面级 static / regexp / title / selector + 忽略规则）
 *   - 把「各页面译法一致」的词条提取为全局词库 u，实现任意页面兜底
 *   - 各页面与公共词库不同的译法保留为页面差异 x
 *   - 合并 src/overrides.json 修正层
 *
 * 用法：
 *   node build.mjs
 *   DICT_SHA=<40位commit> node build.mjs   # CI 在提交 dist/dict.js 后使用
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const REPO = 'FVsonar/github-chinese';
const REPO_URL = 'https://github.com/' + REPO;
const CDN = 'https://cdn.jsdelivr.net/gh/' + REPO;
const CORE_MAX_KEY = 32;
const CORE_PAGES = [
  'homepage', 'dashboard', 'feed', 'page-profile', 'settings', 'notifications',
  'repository', 'repository/tree', 'repository/blob', 'repository/issues',
  'repository/pulls', 'repository/pull', 'repository/commit', 'repository/compare',
  'repository/releases', 'repository/actions', 'repository/discussions',
  'repository/settings', 'repository/wiki', 'search', 'issues', 'pulls',
  'new', 'explore', 'gist', 'session-authentication'
];

const readJSON = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/^\uFEFF/, ''));
const write = (file, content) => {
  const full = path.join(ROOT, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
  return full;
};

/* ---------- 读取版本 ---------- */
const semver = readJSON('version.json');
const dictMeta = readJSON('locals.meta.json');
const VERSION = `${semver.major}.${semver.minor}.${semver.build}`;
const DICT_VERSION = dictMeta.version;
// 词库代次：上游版本 + 本脚本版本（补零，保证字符串比较等价于数值比较）。
// 这样即使只改 overrides/引擎，运行时同步也能识别出新词库。
const DICT_GEN = DICT_VERSION + '#' + [semver.major, semver.minor, semver.build]
  .map((n) => String(n).padStart(6, '0')).join('.');
const DICT_DATE = (DICT_VERSION.match(/(\d{4}-\d{2}-\d{2})$/) || [])[1] || '';

/* ---------- 读取上游词库 ---------- */
const localsCode = fs.readFileSync(path.join(ROOT, 'locals.js'), 'utf8');
const sandbox = { console };
vm.createContext(sandbox);
vm.runInContext(localsCode, sandbox, { filename: 'locals.js' });
if (!sandbox.I18N || !sandbox.I18N['zh-CN']) throw new Error('locals.js 中没有 I18N["zh-CN"]');
const L = sandbox.I18N['zh-CN'];
const CONF = sandbox.I18N.conf || {};

/* ---------- 工具 ---------- */
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const ZERO_WIDTH = /[\u200b\u200c\u200d\u2060\ufeff]/g;
const WS = /[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/g;
const normKey = (s) => String(s).replace(ZERO_WIDTH, '').replace(WS, ' ').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').trim();
const normVal = (s) => String(s).trim();
const isSafeKey = (k) => k && k !== '__proto__' && k !== 'constructor' && k !== 'prototype';
// locals.js 在 vm 沙箱里执行，RegExp 来自另一个 realm，instanceof 会失效
const isRegExp = (v) => Object.prototype.toString.call(v) === '[object RegExp]';

function setOwn(obj, key, value) {
  if (!isSafeKey(key)) return;
  Object.defineProperty(obj, key, { value, enumerable: true, writable: true, configurable: true });
}

function overrideRules(list) {
  const out = [];
  for (const rule of list || []) {
    if (!Array.isArray(rule) || typeof rule[0] !== 'string') continue;
    out.push([rule[0], rule[1] || '', String(rule[2] == null ? '' : rule[2])]);
  }
  return out;
}

let skippedFunctionRules = 0;
function serializeRules(list) {
  const out = [];
  for (const rule of list || []) {
    if (!Array.isArray(rule) || !isRegExp(rule[0])) continue;
    // 上游部分规则用函数做动态替换（日期、相对时间、表情等）。函数无法安全序列化，
    // 直接跳过；等价能力由引擎内置的日期/相对时间格式化和 overrides.regexp 提供。
    if (typeof rule[1] === 'function') { skippedFunctionRules++; continue; }
    out.push([rule[0].source, rule[0].flags || '', String(rule[1] == null ? '' : rule[1])]);
  }
  return out;
}

function serializeRegex(re) {
  return isRegExp(re) ? { s: re.source, f: re.flags || '' } : null;
}

function cleanStatic(staticObj, target) {
  for (const [rawKey, rawVal] of Object.entries(staticObj || {})) {
    if (typeof rawVal !== 'string') continue;
    const key = normKey(rawKey);
    const val = normVal(rawVal);
    if (!key || !val || key === val) continue;
    setOwn(target, key, val);
  }
  return target;
}

/* ---------- 合并 overrides ---------- */
const overrides = readJSON('src/overrides.json');
const forceMap = Object.create(null);
for (const [rawKey, v] of Object.entries(overrides.force || {})) {
  const k = normKey(rawKey);
  if (typeof v === 'string' && isSafeKey(k)) setOwn(forceMap, k, v);
}

/* ---------- 公共词库 ---------- */
const pubStatic = cleanStatic(L.public && L.public.static, Object.create(null));
const pubRules = serializeRules(L.public && L.public.regexp);
const pubTitle = {
  s: cleanStatic(L.public && L.public.title && L.public.title.static, Object.create(null)),
  r: serializeRules(L.public && L.public.title && L.public.title.regexp)
};
const pubSelectors = [];
for (const row of (L.public && L.public.selector) || []) {
  if (Array.isArray(row) && typeof row[0] === 'string' && typeof row[1] === 'string') {
    pubSelectors.push([row[0], row[1]]);
  }
}

/* ---------- 页面差异 + 全局词库 ---------- */
const pageNames = [];
const valueIndex = new Map(); // key -> Set(values)
const valueCounts = new Map(); // key -> Map(value -> count)
const pageStatics = new Map();
for (const [name, page] of Object.entries(L)) {
  if (name === 'public' || name === 'title' || !page || typeof page !== 'object') continue;
  pageNames.push(name);
  const statics = cleanStatic(page.static, Object.create(null));
  pageStatics.set(name, statics);
  for (const [k, v] of Object.entries(statics)) {
    if (!valueIndex.has(k)) {
      valueIndex.set(k, new Set());
      valueCounts.set(k, new Map());
    }
    valueIndex.get(k).add(v);
    const counts = valueCounts.get(k);
    counts.set(v, (counts.get(v) || 0) + 1);
  }
}

const universal = Object.create(null);
for (const [k, values] of valueIndex) {
  if (values.size === 1) {
    setOwn(universal, k, values.values().next().value);
    continue;
  }
  // 冲突词条也要有全站默认译法，否则 AppHeader 之类只出现在个别页面的 UI 会漏翻。
  // 优先用公共词库的译法，其次取出现次数最多的译法；页面差异 x 仍会覆盖具体页面。
  if (hasOwn(pubStatic, k)) {
    setOwn(universal, k, pubStatic[k]);
    continue;
  }
  const counts = valueCounts.get(k);
  let best = values.values().next().value;
  let bestCount = -1;
  for (const v of values) {
    const c = counts.get(v) || 0;
    if (c > bestCount) { best = v; bestCount = c; }
  }
  setOwn(universal, k, best);
}

// 应用到公共词库的全局覆盖（键与词库一样做弯引号/空白归一化）
for (const [rawKey, v] of Object.entries(overrides.global || {})) {
  const k = normKey(rawKey);
  if (typeof v !== 'string' || !v || !isSafeKey(k)) continue;
  if (hasOwn(pubStatic, k)) setOwn(pubStatic, k, v);
  else setOwn(universal, k, v);
}

// 页面差异：页面译法与（公共 → 全局）不同才记录
const pageDelta = Object.create(null);
for (const [name, statics] of pageStatics) {
  for (const [k, v] of Object.entries(statics)) {
    const base = hasOwn(pubStatic, k) ? pubStatic[k] : universal[k];
    if (base === undefined || base !== v) {
      if (!pageDelta[name]) pageDelta[name] = Object.create(null);
      setOwn(pageDelta[name], k, v);
    }
  }
}

// 项目级全局覆盖也同步到已有页面差异，保持全站一致
for (const [rawKey, v] of Object.entries(overrides.global || {})) {
  const k = normKey(rawKey);
  if (typeof v !== 'string' || !v) continue;
  for (const name of Object.keys(pageDelta)) {
    if (hasOwn(pageDelta[name], k)) setOwn(pageDelta[name], k, v);
  }
}

// 页面级覆盖
for (const [name, entries] of Object.entries(overrides.pages || {})) {
  if (!entries || typeof entries !== 'object') continue;
  if (!pageDelta[name]) pageDelta[name] = Object.create(null);
  for (const [rawKey, v] of Object.entries(entries)) {
    const k = normKey(rawKey);
    if (typeof v === 'string' && v) setOwn(pageDelta[name], k, v);
  }
  if (pageNames.indexOf(name) < 0) pageNames.push(name);
}

/* ---------- 页面正则 / 标题 / 选择器表 ---------- */
const pageRules = Object.create(null);
const pageTitles = Object.create(null);
const pageSelectors = Object.create(null);
for (const name of pageNames) {
  const page = L[name];
  if (!page) continue;
  const rules = serializeRules(page.regexp);
  if (rules.length) setOwn(pageRules, name, rules);
  if (page.title) {
    const t = {
      s: cleanStatic(page.title.static, Object.create(null)),
      r: serializeRules(page.title.regexp)
    };
    if (Object.keys(t.s).length || t.r.length) setOwn(pageTitles, name, t);
  }
  const sel = [];
  for (const row of page.selector || []) {
    if (Array.isArray(row) && typeof row[0] === 'string' && typeof row[1] === 'string') sel.push([row[0], row[1]]);
  }
  if (sel.length) setOwn(pageSelectors, name, sel);
}

// 全局补充正则放在公共规则之前，优先命中数字/日期等模式
if (Array.isArray(overrides.regexp)) {
  pubRules.unshift(...overrideRules(overrides.regexp));
}

/* ---------- conf ---------- */
const conf = {
  rp: serializeRegex(CONF.rePagePath),
  rprepo: serializeRegex(CONF.rePagePathRepo),
  rporg: serializeRegex(CONF.rePagePathOrg),
  cd: Array.isArray(CONF.characterDataPage) ? CONF.characterDataPage.slice() : [],
  ig: CONF.ignoreSelectorPage || {},
  im: CONF.ignoreMutationSelectorPage || {},
  tags: Array.isArray(CONF.reIgnoreTag) ? CONF.reIgnoreTag.slice() : [],
  nav: CONF.reactGlobalNavLabels || {}
};

const pagesFlag = Object.create(null);
for (const name of pageNames) setOwn(pagesFlag, name, true);

/* ---------- 完整词库 ---------- */
const full = {
  m: { v: DICT_VERSION, d: DICT_DATE, g: DICT_GEN, k: 'full' },
  c: conf,
  p: { s: pubStatic, r: pubRules, t: pubTitle, x: pubSelectors },
  u: universal,
  x: pageDelta,
  r: pageRules,
  t: pageTitles,
  z: pageSelectors,
  pages: pagesFlag,
  o: { force: forceMap, ignoreExtra: overrides.ignoreExtra || [] }
};

/* ---------- 核心子集（精简版内联） ---------- */
const coreUniversal = Object.create(null);
for (const [k, v] of Object.entries(universal)) {
  if (k.length <= CORE_MAX_KEY) setOwn(coreUniversal, k, v);
}
for (const k of Object.keys(forceMap)) {
  if (hasOwn(universal, k)) setOwn(coreUniversal, k, universal[k]);
  else if (hasOwn(pubStatic, k)) setOwn(coreUniversal, k, pubStatic[k]);
}
for (const [rawKey, v] of Object.entries(overrides.global || {})) {
  const k = normKey(rawKey);
  if (typeof v === 'string' && v) setOwn(coreUniversal, k, v);
}
const coreRules = pubRules.slice();
const coreTitles = { s: { ...pubTitle.s }, r: pubTitle.r.slice() };
const coreSelectors = pubSelectors.slice();
const coreSelectorsByPage = Object.create(null);
const corePageRules = Object.create(null);
const corePageTitles = Object.create(null);
for (const name of CORE_PAGES) {
  if (pageRules[name]) corePageRules[name] = pageRules[name];
  if (pageTitles[name]) corePageTitles[name] = pageTitles[name];
  if (pageSelectors[name]) coreSelectorsByPage[name] = pageSelectors[name];
}
const core = {
  m: { ...full.m, k: 'core' },
  c: conf,
  p: { s: pubStatic, r: coreRules, t: coreTitles, x: coreSelectors },
  u: coreUniversal,
  x: pageDelta,
  r: corePageRules,
  t: corePageTitles,
  z: coreSelectorsByPage,
  pages: pagesFlag,
  o: { force: forceMap, ignoreExtra: overrides.ignoreExtra || [] }
};

/* ---------- 生成产物 ---------- */
const enginePath = path.join(ROOT, 'src', 'engine.js');
let engine = fs.readFileSync(enginePath, 'utf8');
if (!engine.includes('/*__CORE__*/null') || !engine.includes('/*__META__*/null')) {
  throw new Error('src/engine.js 中缺少 __CORE__ / __META__ 占位符');
}

const dictFile = 'dist/dict.js';
const dictCode = '/* 由 build.mjs 生成，请勿手改。词库版本 ' + DICT_VERSION + '；'
  + '词条数据来自 https://github.com/maboloshi/github-chinese，GPL-3.0 */\n'
  + 'var GHC_DICT = window.GHC_DICT = ' + JSON.stringify(full) + ';\n';
write(dictFile, dictCode);

// @require 指向的 commit 必须包含刚写出的 dict.js；CI 在提交后通过 DICT_SHA 传入
// 词库 commit SHA 的来源（按优先级）：
//   1) 环境变量 DICT_SHA（发布时显式指定）
//   2) dict-sha.txt（CI 在提交 dist/dict.js 后写入，保证构建可复现）
//   3) 当前 HEAD（本地开发；若该提交不含 dist/dict.js，@require 会 404）
//   4) @main（本地首次构建；Tampermonkey 可用，GreasyFork 不收 @main 形式的 @require）
let dictSha = (process.env.DICT_SHA || '').trim();
let dictShaSource = dictSha ? 'env' : '';
if (!/^[a-f0-9]{40}$/i.test(dictSha)) {
  dictSha = '';
  try {
    const fromFile = fs.readFileSync(path.join(ROOT, 'dict-sha.txt'), 'utf8').trim();
    if (/^[a-f0-9]{40}$/i.test(fromFile)) { dictSha = fromFile; dictShaSource = 'file'; }
  } catch { /* 文件不存在 */ }
}
if (!dictSha) {
  try {
    dictSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
    if (/^[a-f0-9]{40}$/i.test(dictSha)) dictShaSource = 'head';
    else dictSha = '';
  } catch {
    dictSha = '';
  }
}
if (dictSha) {
  let committedDict = null;
  try {
    committedDict = execFileSync('git', ['show', dictSha + ':dist/dict.js'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch { /* 浅克隆里可能取不到该 commit，或该 commit 还没有 dict.js */ }
  if (committedDict !== null) {
    if (committedDict !== dictCode) {
      console.warn('! ' + dictSha.slice(0, 7) + ' 中的 dist/dict.js 与本次构建不一致，请更新 dict-sha.txt 或让 CI 重建');
    }
  } else if (dictShaSource === 'head') {
    // 只有回退到 HEAD 时才必须确认该提交确实带词库；显式 pin 的 SHA 直接信任。
    console.warn('! ' + dictSha.slice(0, 7) + ' 中还没有 dist/dict.js，回退到 @main');
    dictSha = '';
  } else {
    console.warn('! 无法校验 ' + dictSha.slice(0, 7) + ' 中的 dist/dict.js（可能是浅克隆），仍使用 dict-sha.txt');
  }
}
const dictURL = dictSha ? `${CDN}@${dictSha}/dist/dict.js` : `${CDN}@latest/dist/dict.js`;
if (!dictSha) console.warn('! 未找到可用的词库 commit SHA，@require 暂用 @latest（GreasyFork 不收这种形式，发布请走 CI）');

function header({ selfPath, requireDict }) {
  return [
    '// ==UserScript==',
    '// @name         GitHub汉化脚本',
    '// @name:en      GitHub Chinese Localization',
    '// @namespace    ' + REPO_URL,
    '// @version      ' + VERSION,
    '// @description  把 GitHub 网页界面汉化成中文：即时翻译、全站词库兜底、词库自动同步',
    '// @description:en  Localize the GitHub web UI into Simplified Chinese (zh-CN)',
    '// @author       FVsonar',
    '// @license      GPL-3.0',
    '// @icon         https://github.githubassets.com/pinned-octocat.svg',
    '// @homepageURL  ' + REPO_URL,
    '// @supportURL   ' + REPO_URL + '/issues',
    '// @downloadURL  ' + selfPath,
    '// @updateURL    ' + selfPath,
    ...(requireDict ? ['// @require      ' + dictURL] : []),
    '// @match        https://github.com/*',
    '// @match        https://gist.github.com/*',
    '// @match        https://skills.github.com/*',
    '// @match        https://education.github.com/*',
    '// @match        https://www.githubstatus.com/*',
    '// @run-at       document-start',
    '// @grant        GM_addStyle',
    '// @grant        GM_getValue',
    '// @grant        GM_setValue',
    '// @grant        GM_registerMenuCommand',
    '// @grant        GM_unregisterMenuCommand',
    '// @grant        GM_notification',
    '// @grant        GM_setClipboard',
    '// @grant        GM_xmlhttpRequest',
    '// @connect      cdn.jsdelivr.net',
    '// @connect      fastly.jsdelivr.net',
    '// @connect      gcore.jsdelivr.net',
    '// @connect      testingcf.jsdelivr.net',
    '// @connect      raw.githubusercontent.com',
    '// ==/UserScript==',
    ''
  ].join('\n');
}

// jsDelivr 的 @main 分支解析缓存可能长时间陈旧；@latest 按 tag 解析，发版后即可用。
const slimHeader = header({ selfPath: CDN + '@latest/main.user.js', requireDict: true });
const fullHeader = header({ selfPath: CDN + '@latest/dist/github-chinese-full.user.js', requireDict: false });

const metaLiteral = JSON.stringify({ v: VERSION, dict: DICT_VERSION, sha: dictSha || null });
const coreLiteral = JSON.stringify(core);

let slimBody = engine
  .replace('/*__META__*/null', metaLiteral)
  .replace('/*__CORE__*/null', coreLiteral);
const fullBody = '/* 完整词库内联，断网可用 */\nvar GHC_DICT = ' + JSON.stringify(full) + ';\n'
  + engine.replace('/*__META__*/null', metaLiteral).replace('/*__CORE__*/null', 'null');

const slim = slimHeader + slimBody;
const fullBuild = fullHeader + fullBody;

for (const [file, content, label] of [
  ['main.user.js', slim, 'slim'],
  ['dist/github-chinese-full.user.js', fullBuild, 'full']
]) {
  const out = write(file, content);
  execFileSync(process.execPath, ['--check', out], { stdio: 'inherit' });
  console.log(`✓ ${label.padEnd(5)} ${path.relative(ROOT, out)}  ${(Buffer.byteLength(content, 'utf8') / 1024).toFixed(1)} KB`);
}

/* ---------- 统计与自检 ---------- */
const stats = {
  version: VERSION,
  dictVersion: DICT_VERSION,
  pages: pageNames.length,
  publicKeys: Object.keys(pubStatic).length,
  universalKeys: Object.keys(universal).length,
  pageDeltaKeys: Object.values(pageDelta).reduce((n, o) => n + Object.keys(o).length, 0),
  coreKeys: Object.keys(coreUniversal).length,
  dictBytes: Buffer.byteLength(dictCode, 'utf8')
};
console.log('✓ dict  ' + dictFile + '  ' + (stats.dictBytes / 1024).toFixed(1) + ' KB');
stats.skippedFunctionRules = skippedFunctionRules;
console.log(JSON.stringify(stats, null, 2));
if (!dictSha) console.warn('! 发布前请执行：DICT_SHA=$(git rev-parse HEAD) node build.mjs');
