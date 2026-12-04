import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const VERSION = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
const DICT_CODE = fs.readFileSync('dist/dict.js', 'utf8');
const SCRIPT = fs.readFileSync('main.user.js', 'utf8')
  .replace(/^\/\/ ==UserScript==[\s\S]*?\/\/ ==\/UserScript==\n/, '');

const HTML = `<!doctype html><html lang="en"><head>
<meta name="analytics-location" content="/<user-name>/<repo-name>">
<title>Issues · owner/repo · GitHub</title></head>
<body class="logged-in">
<header class="GlobalNav">
  <button data-content="Products"><span>Products</span></button>
  <button>Notifications</button>
  <input placeholder="Search or jump to...">
</header>
<a href="#main">Skip to content</a>
<nav aria-label="Repository navigation">Repository navigation</nav>
<button aria-label="Star" title="Star">Star</button>
<span id="plain-star">Star</span>
<article class="markdown-body"><p>Settings</p></article>
<pre><code>Settings</code></pre>
<div class="updated" title="Updated">Updated</div>
<div class="commits">1,919 Commits</div>
<div class="results">7.4M results</div>
<div class="license">GPL-3.0 license</div>
<div class="date">on Jul 24, 2025</div>
<div class="relative">6 minutes ago</div>
<div class="QueryBuilder-StyledInputContainer"><span id="query">is:issue state:open</span></div>
<span id="query2">is:issue</span>
<li class="mt-2"><h2 id="sidebar-releases">Releases</h2></li>
<span id="chars">290 characters remaining</span>
<span id="pin">Pin</span>
</body></html>`;

function boot({ url = 'https://github.com/owner/repo/issues?ghc_debug=1', html = HTML, full = true } = {}) {
  const dom = new JSDOM(html, { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  const store = new Map();
  window.GM_addStyle = () => {};
  window.GM_getValue = (k, d) => (store.has(k) ? store.get(k) : d);
  window.GM_setValue = (k, v) => store.set(k, v);
  window.GM_registerMenuCommand = () => null;
  window.GM_unregisterMenuCommand = () => {};
  window.GM_notification = () => {};
  window.GM_setClipboard = () => {};
  window.GM_xmlhttpRequest = () => {};
  if (full) window.eval(DICT_CODE);
  window.eval(SCRIPT);
  return { dom, window };
}

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

test('基础翻译、属性、标题与用户内容保护', async () => {
  const { window } = boot();
  await tick();
  const doc = window.document;
  assert.equal(doc.documentElement.lang, 'zh-CN');
  assert.equal(doc.documentElement.getAttribute('data-ghc-version'), VERSION);
  assert.equal(doc.querySelector('header button').textContent, '产品');
  assert.equal(doc.querySelectorAll('header button')[1].textContent, '通知');
  assert.equal(doc.querySelector('a').textContent, '跳到主要内容');
  assert.equal(doc.querySelector('button[aria-label]').getAttribute('aria-label'), '星标');
  assert.equal(doc.querySelector('#plain-star').textContent, '星标');
  assert.equal(doc.querySelector('input').placeholder, '搜索或跳转到…');
  assert.equal(doc.querySelector('.markdown-body p').textContent, 'Settings');
  assert.equal(doc.querySelector('code').textContent, 'Settings');
  assert.equal(doc.querySelector('.updated').textContent, '最后更新');
  assert.equal(doc.querySelector('.commits').textContent, '1,919 次提交');
  assert.equal(doc.querySelector('.results').textContent, '7.4M 个结果');
  assert.equal(doc.querySelector('.license').textContent, 'GPL-3.0 许可证');
  assert.equal(doc.querySelector('.date').textContent, '2025年7月24日');
  assert.equal(doc.querySelector('.relative').textContent, '6 分钟前');
  assert.equal(doc.title, '议题 · owner/repo · GitHub');
  assert.equal(window.__GHC__.state.pageType, 'repository/issues');
  // 搜索限定符必须保持原样，不能被翻成“是:议题 / state:打开”
  assert.equal(doc.querySelector('#query').textContent, 'is:issue state:open');
  assert.equal(doc.querySelector('#query2').textContent, 'is:issue');
  assert.equal(window.__GHC__.translate('state:open'), null);
  assert.equal(doc.querySelector('#sidebar-releases').textContent, '发行版');
  assert.equal(doc.querySelector('#chars').textContent, '还可输入 290 个字符');
  assert.equal(doc.querySelector('#pin').textContent, '置顶');
  assert.equal(window.__GHC__.translate('Edit repository details'), '编辑仓库详情');
});

test('动态新增节点会被即时翻译', async () => {
  const { window } = boot();
  await tick();
  const p = window.document.createElement('p');
  p.textContent = 'Pull requests';
  window.document.body.appendChild(p);
  await tick();
  assert.equal(p.textContent, '拉取请求');

  const input = window.document.createElement('input');
  input.setAttribute('placeholder', 'Filter by author');
  window.document.body.appendChild(input);
  await tick();
  assert.equal(input.getAttribute('placeholder'), '按作者筛选');
});

test('React 式回写英文后能自动补翻', async () => {
  const { window } = boot();
  await tick();
  const el = window.document.querySelector('#plain-star');
  el.textContent = 'Star';
  await tick();
  assert.equal(el.textContent, '星标');
});

test('核心子集也能覆盖新版顶栏（无 @require 词库）', async () => {
  const { window } = boot({ full: false });
  await tick();
  const doc = window.document;
  assert.equal(doc.querySelector('header button').textContent, '产品');
  assert.equal(doc.querySelector('a').textContent, '跳到主要内容');
  assert.equal(doc.querySelector('button[aria-label]').getAttribute('aria-label'), '星标');
});

test('高优先级覆盖修正上游错译', async () => {
  const { window } = boot();
  await tick();
  const g = window.__GHC__;
  assert.equal(g.translate('Unstar'), '取消星标');
  assert.equal(g.translate('Notifications'), '通知');
  assert.equal(g.translate('Actions'), null, 'Actions 作为品牌名保持原文');
});

test('跳转后重新识别页面类型与标题', async () => {
  const { window } = boot();
  await tick();
  window.history.pushState({}, '', '/search?q=react&type=repositories');
  window.document.title = 'Repository search results · GitHub';
  await tick(60);
  const g = window.__GHC__;
  assert.equal(g.state.pageType, 'search');
  assert.equal(g.translate('repositories'), '仓库');
});

test('函数型规则不会把源码泄漏成译文', async () => {
  const { window } = boot();
  await tick();
  const text = window.__GHC__.translate('on Jul 24, 2025');
  assert.ok(text && !text.includes('function') && !text.includes('=>'), String(text));
});
